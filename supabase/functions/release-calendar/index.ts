// Takvim işi (pg_cron, her akşam 19:00 TR): kütüphanelerdeki içeriklerin yaklaşan tarihlerini tazeler
// ve günü gelen olaylar için içeriği kütüphanesinde tutanlara bildirim yazar (dizide yalnızca güncel takip edene).
// Gövdeye güvenmez; bir içerik 20 saatte bir taranır, tekrar çağrılması zararsızdır.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { anilistReadEvents, anilistUpcomingEpisodes } from "../_shared/anilist.ts";
import { podcastEvents } from "../_shared/episodes.ts";
import { wantsEpisode, type WatchEntry } from "../_shared/episode-notice.ts";
import { comicUpcomingIssues } from "../_shared/comics.ts";
import { channelRecentVideos } from "../_shared/youtube.ts";
import { getPodcastDetail } from "../_shared/itunes.ts";
import { upcomingBookDate } from "../_shared/openlibrary.ts";
import { allRows } from "../_shared/all-rows.ts";
import { adminClient, cors, getUserId, internalOnly, json, pokeSendPush, rateLimited } from "../_shared/http.ts";
import { igdbIdForSteam, igdbReleaseDate } from "../_shared/igdb.ts";
import { tmdbUpcoming, type UpcomingEvent } from "../_shared/tmdb.ts";
import { withLang, L, localesOf, pick } from "../_shared/i18n.ts";

const RECHECK_MS = 20 * 60 * 60 * 1000;
const BUDGET_MS = 100_000;
const CONCURRENCY = 4;

/** Türkiye'ye göre bugün (YYYY-MM-DD). */
const todayTr = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

interface Media {
  id: string;
  type: string;
  title: string;
  year?: number | null;
  metadata: Record<string, unknown> | null;
}

/** Hangi durumdaki kayıtlar takvime girer: diziler bitmiş olsa da yeni sezon için izlenir. */
const WATCH_STATUSES: Record<string, string[]> = {
  movie: ["planned", "in_progress"],
  tv: ["planned", "in_progress", "completed"],
  anime: ["planned", "in_progress", "completed"],
  // Manga / novel: AniList yalnızca henüz başlamamış serilerin başlangıç gününü veriyor.
  manga: ["planned", "in_progress"],
  novel: ["planned", "in_progress"],
  game: ["planned", "in_progress"],
  // Sizden gelenler'deki makale ve müzikler (çıkış tarihi varsa).
  article: ["planned", "in_progress"],
  music: ["planned", "in_progress"],
  // Çıkmamış kitaplar (Google Books ön sipariş tarihi) ve takip edilen podcastlerin yeni bölümleri.
  book: ["planned"],
  podcast: ["planned", "in_progress"],
  // Sesli kitap: gelecek tarihli olanların çıkışı; çizgi roman: takip edilen serinin yeni sayıları.
  audiobook: ["planned"],
  comic: ["planned", "in_progress"],
  // YouTube: takip edilen kanalların yeni videoları (yalnızca "Takip ediyorum").
  youtube: ["in_progress"],
};

/** IGDB saniyede ~4 istek kabul ediyor: oyun isteklerini 300 ms aralıkla sıraya koy. */
let nextIgdb = 0;
async function igdbSlot<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextIgdb - now);
  nextIgdb = Math.max(now, nextIgdb) + 300;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return fn();
}

/** media_events.label Türkçe saklanır; İngilizce bildirim için çevirir. */
function labelEn(label: string): string {
  const fixed: Record<string, string> = {
    "Çıkış": "Release",
    "Türkiye'de vizyonda": "In theaters in Türkiye",
    "Dijitalde": "Digital release",
    "Yayına başlıyor": "Premieres",
  };
  if (fixed[label]) return fixed[label];
  let m: RegExpMatchArray | null;
  const suffix: Record<string, string> = {
    "her gün yeni bölüm": "new episode daily",
    "ara öncesi son bölüm": "last before a break",
    "aradan dönüyor": "back from break",
    "günlük": "daily",
    "haftada birkaç bölüm": "several a week",
    "haftalık": "weekly",
    "iki haftada bir": "every two weeks",
    "aylık": "monthly",
  };
  if ((m = label.match(/^(.+) · (.+)$/)) && suffix[m[2]]) return `${labelEn(m[1])} · ${suffix[m[2]]}`;
  if ((m = label.match(/^(\d+)\. sezon finali \((\d+)\. bölüm\)$/))) return `Season ${m[1]} finale (episode ${m[2]})`;
  if ((m = label.match(/^Final \((\d+)\. bölüm\)$/))) return `Finale (episode ${m[1]})`;
  if ((m = label.match(/^Yeni bölüm bekleniyor · (.+)$/))) return `New episode expected · ${suffix[m[1]] ?? m[1]}`;
  if ((m = label.match(/^Yeni bölüm: (.+)$/))) return `New episode: ${m[1]}`;
  if ((m = label.match(/^Yeni video bekleniyor · (.+)$/))) return `New video expected · ${suffix[m[1]] ?? m[1]}`;
  if ((m = label.match(/^Yeni video: (.+)$/))) return `New video: ${m[1]}`;
  if ((m = label.match(/^Tahmini: (.+)$/))) return `Expected: ${m[1]}`;
  if ((m = label.match(/^(\d+)\. sezon (\d+)\. bölüm$/))) return `Season ${m[1]}, episode ${m[2]}`;
  if ((m = label.match(/^(\d+)\. sezon başlıyor$/))) return `Season ${m[1]} starts`;
  if ((m = label.match(/^(\d+)\. bölüm$/))) return `Episode ${m[1]}`;
  if ((m = label.match(/^(.+)\. sayı$/))) return `Issue #${m[1]}`;
  return label;
}

async function eventsFor(m: Media): Promise<UpcomingEvent[]> {
  const meta = m.metadata ?? {};
  // Sizden gelenler: üreticinin girdiği çıkış tarihi.
  if (typeof meta.creation_id === "string") {
    return typeof meta.release_date === "string" ? [{ kind: "release", date: meta.release_date, label: "Çıkış" }] : [];
  }
  if (m.type === "anime" && typeof meta.anilist_id === "number") {
    const eps = await anilistUpcomingEpisodes(meta.anilist_id);
    if (eps.length) return eps;
  }
  if ((m.type === "manga" || m.type === "novel") && typeof meta.anilist_id === "number") {
    // Yayında / bitmiş seriler için AniList'e sorma (takvim verisi yok; hız limitini koru).
    const st = meta.publish_status;
    if (typeof st === "string" && st !== "not_yet_released") return [];
    return anilistReadEvents(meta.anilist_id);
  }
  if ((m.type === "movie" || m.type === "tv" || m.type === "anime") && typeof meta.tmdb_id === "number") {
    const t = meta.tmdb_type === "movie" ? "movie" : "tv";
    return tmdbUpcoming(t, meta.tmdb_id);
  }
  if (m.type === "book") {
    // Yalnızca yeni (ya da yayım yılı bilinmeyen) kitaplar: eski kitabın yeni baskısı "çıkış" sayılmasın.
    const year = m.year ?? null;
    if (year && year < new Date().getFullYear()) return [];
    const author = Array.isArray(meta.authors) ? String(meta.authors[0] ?? "") || null : null;
    const date = await upcomingBookDate(m.title, author, todayTr()).catch(() => null);
    return date ? [{ kind: "release", date, label: "Çıkış" }] : [];
  }
  if (m.type === "audiobook") {
    // Tarih aramada yazılır (iTunes); yalnızca gelecek tarihliler, API çağrısı yok.
    const d = typeof meta.release_date === "string" ? meta.release_date : null;
    return d && d > todayTr() ? [{ kind: "release", date: d, label: "Çıkış" }] : [];
  }
  if (m.type === "comic" && typeof meta.gcd_id === "number") {
    // Bitmiş serilerde GCD'ye sorma.
    if (meta.publish_status === "finished") return [];
    return comicUpcomingIssues(meta.gcd_id, todayTr());
  }
  if (m.type === "youtube" && meta.yt_kind === "channel" && typeof meta.yt_channel_id === "string") {
    // Kanalın RSS'i (anahtarsız, kota yok): son video ve yayın sıklığına göre sıradaki.
    const videos = await channelRecentVideos(meta.yt_channel_id);
    return podcastEvents(videos, todayTr(), "video");
  }
  if (m.type === "podcast" && typeof meta.itunes_id === "number") {
    const d = await getPodcastDetail(meta.itunes_id).catch(() => null);
    return d ? podcastEvents(d.episodes, todayTr()) : [];
  }
  if (m.type === "game") {
    let igdbId = typeof meta.igdb_id === "number" ? meta.igdb_id : null;
    if (!igdbId && typeof meta.steam_appid === "number") {
      const appId = meta.steam_appid;
      igdbId = await igdbSlot(() => igdbIdForSteam(appId));
    }
    if (!igdbId) return [];
    const id = igdbId;
    const date = await igdbSlot(() => igdbReleaseDate(id));
    if (!date) return [];
    // IGDB kesin tarihi olmayan oyunlara yıl / çeyrek sonunu koyar (31 Aralık, 31 Mart…): bunlar tahmini.
    const approx = /-(12-31|03-31|06-30|09-30)$/.test(date);
    return [{ kind: "release", date, label: approx ? `Tahmini: ${date.slice(0, 4)}` : "Çıkış" }];
  }
  return [];
}

async function candidates(db: SupabaseClient): Promise<Media[]> {
  const rows = await allRows<{ media_id: string; status: string }>((from, to) =>
    db
      .from("user_library")
      .select("media_id, status")
      .in("status", ["planned", "in_progress", "completed"])
      .order("user_id")
      .order("media_id")
      .range(from, to)
  );
  const statusesByMedia = new Map<string, Set<string>>();
  for (const r of rows) {
    const s = statusesByMedia.get(r.media_id) ?? new Set<string>();
    s.add(r.status);
    statusesByMedia.set(r.media_id, s);
  }
  const ids = [...statusesByMedia.keys()];
  const media: Media[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db
      .from("media_items")
      .select("id, type, title, year, metadata")
      .in("id", ids.slice(i, i + 300))
      .in("type", Object.keys(WATCH_STATUSES));
    for (const m of (data ?? []) as Media[]) {
      // Makale / müzik yalnızca Sizden gelenler eserleriyse (içe aktarılan binlerce şarkı taranmasın).
      if ((m.type === "article" || m.type === "music") && typeof m.metadata?.creation_id !== "string") continue;
      const wanted = WATCH_STATUSES[m.type] ?? [];
      if ([...(statusesByMedia.get(m.id) ?? [])].some((s) => wanted.includes(s))) media.push(m);
    }
  }
  return media;
}

/** Bir içeriğin yaklaşan tarihlerini tazeler (bildirilmemiş eski tahminler silinir, bildirilenler kalır). */
async function refreshMedia(db: SupabaseClient, m: Media, today: string): Promise<void> {
  const events = (await eventsFor(m)).filter((e) => e.date >= today);
  // Bildirilmemiş eski tahminleri sil (tarih kaymış olabilir), yenilerini ekle; bildirilenler kalır.
  await db.from("media_events").delete().eq("media_id", m.id).eq("notified", false).gte("event_date", today);
  if (events.length) {
    await db.from("media_events").upsert(
      events.map((e) => ({
        media_id: m.id,
        kind: e.kind,
        event_date: e.date,
        label: e.label,
        // Tahmini tarihlerde o gün bildirim gönderme.
        notified: e.label.startsWith("Tahmini") || e.label.startsWith("Yeni bölüm bekleniyor"),
      })),
      { onConflict: "media_id,kind,event_date", ignoreDuplicates: true },
    );
  }
  await db.from("media_event_checks").upsert({ media_id: m.id, checked_at: new Date().toISOString() });
}

/**
 * Uygulama çağrısı: kullanıcı kütüphanesine yeni eklediği içeriklerin tarihlerini hemen ister (gece işini
 * beklemeden takvimde görünsün). Yalnızca kendi kütüphanesindekiler, en fazla 20 içerik; bildirim gönderilmez.
 */
async function refreshForUser(req: Request, db: SupabaseClient): Promise<Response> {
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Yetkisiz", "Unauthorized") }, 403);
  const limited = await rateLimited(db, userId, "calendar-refresh", 30, 600);
  if (limited) return limited;
  let mediaIds: string[] = [];
  try {
    ({ mediaIds = [] } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  const ids = (Array.isArray(mediaIds) ? mediaIds : []).filter((x) => /^[0-9a-f-]{36}$/i.test(String(x))).slice(0, 20);
  if (ids.length === 0) return json({ checked: 0 });
  const { data: rows } = await db
    .from("user_library")
    .select("media:media_items(id, type, title, year, metadata)")
    .eq("user_id", userId)
    .in("media_id", ids);
  // Son 6 saatte taranmış olanları atla (takvim ekranı her açılışta sorabilir).
  const { data: checks } = await db.from("media_event_checks").select("media_id, checked_at").in("media_id", ids);
  const fresh = new Set(
    (checks ?? []).filter((c) => Date.now() - Date.parse(c.checked_at) < 6 * 3600_000).map((c) => c.media_id),
  );
  const today = todayTr();
  let checked = 0;
  for (const r of (rows ?? []) as unknown as { media: Media | null }[]) {
    if (!r.media || !WATCH_STATUSES[r.media.type] || fresh.has(r.media.id)) continue;
    if ((r.media.type === "article" || r.media.type === "music") && typeof r.media.metadata?.creation_id !== "string")
      continue;
    try {
      await refreshMedia(db, r.media, today);
      checked++;
    } catch (e) {
      console.warn("Takvim taranamadı:", r.media.title, e);
    }
  }
  return json({ checked });
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const started = Date.now();
  const db = adminClient();
  // Gizli başlık yoksa: oturumlu kullanıcının tek tek içerik isteği.
  if (!req.headers.get("x-internal-secret")) return refreshForUser(req, db);
  const denied = await internalOnly(req, db);
  if (denied) return denied;
  const today = todayTr();
  let checked = 0;
  const failed: string[] = [];

  try {
    const media = await candidates(db);
    const checks = await allRows<{ media_id: string; checked_at: string }>((from, to) =>
      db.from("media_event_checks").select("media_id, checked_at").order("media_id").range(from, to)
    );
    const lastCheck = new Map(checks.map((c) => [c.media_id, Date.parse(c.checked_at)]));
    const due = media
      .filter((m) => Date.now() - (lastCheck.get(m.id) ?? 0) > RECHECK_MS)
      .sort((a, b) => (lastCheck.get(a.id) ?? 0) - (lastCheck.get(b.id) ?? 0));

    // 1) Tarihleri tazele
    const queue = [...due];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (queue.length && Date.now() - started < BUDGET_MS) {
          const m = queue.shift()!;
          try {
            await refreshMedia(db, m, today);
            checked++;
          } catch (e) {
            console.warn("Takvim taranamadı:", m.title, e);
            failed.push(`${m.title}: ${String(e).slice(0, 120)}`);
          }
        }
      }),
    );

    // 2) Günü gelenler için bildirim
    const { data: todays } = await db
      .from("media_events")
      .select("media_id, kind, event_date, label, media:media_items(title, type, season_episodes:metadata->season_episodes)")
      .eq("event_date", today)
      .eq("notified", false);
    let notified = 0;
    for (const e of (todays ?? []) as unknown as {
      media_id: string;
      kind: string;
      event_date: string;
      label: string;
      media: { title: string; type: string; season_episodes: unknown } | null;
    }[]) {
      const wanted = WATCH_STATUSES[e.media?.type ?? ""] ?? ["planned", "in_progress"];
      // Film / oyun çıkışı yalnızca bekleyenlere; dizi bölümü / sezonu izleyenlere ve bitirenlere.
      const statuses = e.kind === "release" ? wanted.filter((s) => s !== "completed") : wanted;
      const { data: holders } = await db
        .from("user_library")
        .select("user_id, status, progress_season, progress_episode")
        .eq("media_id", e.media_id)
        .in("status", statuses);
      // Dizi / animede yeni bölüm yalnızca güncel takip edene (takvimde yine görünür).
      const series = (e.media?.type === "tv" || e.media?.type === "anime") && e.kind !== "release";
      const counts = Array.isArray(e.media?.season_episodes) ? (e.media.season_episodes as number[]) : null;
      const owners = ((holders ?? []) as (WatchEntry & { user_id: string })[]).filter(
        (o) => !series || wantsEpisode(o, e.label, counts),
      );
      const langs = await localesOf(db, owners.map((o) => o.user_id));
      const rows = owners.map((o) => {
        const l = langs.get(o.user_id) ?? "tr";
        return {
          user_id: o.user_id,
          actor_id: null,
          // YouTube videoları ayrı tür: bildirim ayarlarında ayrıca kapatılabilir.
          kind: e.media?.type === "youtube" ? "video" : "release",
          title: e.media?.title ?? pick(l, "Takvim", "Calendar"),
          body: pick(l, `Bugün: ${e.label}`, `Today: ${labelEn(e.label)}`),
          url: `/media/${e.media_id}`,
        };
      });
      if (rows.length) {
        const { error } = await db.from("notifications").insert(rows);
        if (error) throw error;
        notified += rows.length;
      }
      await db
        .from("media_events")
        .update({ notified: true })
        .eq("media_id", e.media_id)
        .eq("kind", e.kind)
        .eq("event_date", e.event_date);
    }
    if (notified > 0) {
      await pokeSendPush(db);
    }

    return json({
      candidates: media.length,
      due: due.length,
      checked,
      failed: failed.length, firstErrors: failed.slice(0, 3),
      notified,
      remaining: queue.length,
    });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
}));
