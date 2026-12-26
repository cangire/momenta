// Takvim: seçilen günde (gün boşsa önceki günlerde) gelen bilinen filmler, dizi / anime bölümleri, oyunlar, podcast ve
// YouTube kanallarının yenileri.
// Kaynaklar hafta hafta home_cache'te 12 saat (içinde bulunulan hafta 3 saat) tutulur; içerikler media_items'a yazılır ki tek dokunuşla eklenebilsin.
// Anime: haftanın yayın takvimi AniList'ten (yeni başlayanlar, yeni bölümler, finaller).

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { anilistAiring } from "../_shared/anilist.ts";
import {
  addDays,
  channelDays,
  type ChannelRow,
  type DayItem,
  interleave,
  mainChannels,
  pickDay,
  validDay,
  weekStart,
  worthShowing,
} from "../_shared/day-releases.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { L, titleNames, withLang, withTitles } from "../_shared/i18n.ts";
import { igdbReleasedBetween } from "../_shared/igdb.ts";
import { podcastsOutBetween } from "../_shared/itunes.ts";
import { type DatedRelease, tmdbMoviesOn, tmdbTvAiring } from "../_shared/tmdb.ts";
import { channelRecentVideos, knownChannels } from "../_shared/youtube.ts";

const TTL_MS = 12 * 60 * 60 * 1000;
/** Bu hafta: podcast ve videolar gün içinde geliyor. */
const THIS_WEEK_TTL_MS = 3 * 60 * 60 * 1000;
/** Bir kaynak yanıt vermediyse eksik liste yarım saat sonra yeniden denenir. */
const RETRY_MS = 30 * 60 * 1000;
// Sürüm: kayıt biçimi ya da kaynak değişince eski listeler okunmasın.
const PREFIX = "day_releases:5:";

/** Kanal en az 500 bin aboneli olsun (vote_count abone sayısının binde biri, channelItem). */
const MIN_CHANNEL_SCORE = 500;
const CHANNELS = 10;
/** Çok izlenen kanalların listesi (haftada bir yenilenir). */
const POPULAR_KEY = "yt_popular:TR";
/** Kanal listesi değişince artırılır: haftayı beklemeden yenilenir. */
const POPULAR_VERSION = 2;
const POPULAR_TTL_MS = 7 * 86400_000;
/** Kanal ve podcast kaynakları yalnızca son yayınları veriyor: daha eski haftalar sorulmaz. */
const RECENT_DAYS = 14;

const todayTr = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

/** Bulunanları media_items'a yazar, uygulamadaki kimlikleriyle döner. */
async function store(db: SupabaseClient, source: string, found: DatedRelease[]): Promise<DayItem[]> {
  const list = found.filter(worthShowing);
  if (list.length === 0) return [];
  const unique = [...new Map(list.map((r) => [r.item.external_id, r.item])).values()];
  const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: unique });
  if (error) throw error;
  const ids = new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
  return list.flatMap((r) => {
    const id = ids.get(r.item.external_id);
    if (!id) return [];
    return [
      {
        id,
        type: r.item.type,
        title: r.item.title,
        originalTitle: r.item.original_title,
        names: titleNames(r.item.metadata),
        posterUrl: r.item.poster_url,
        date: r.date,
        label: r.label,
        ...(r.episode ? { episode: r.episode } : {}),
        ...(r.season ? { season: r.season } : {}),
        ...(r.detail ? { detail: r.detail } : {}),
      },
    ];
  });
}

/** Türkiye'de çok izlenen kanallar (KNOWN_CHANNELS): bilgileri haftada bir yenilenir, katalogdaki kimlikleriyle saklanır. Alınamazsa eski liste. */
async function popularIds(db: SupabaseClient): Promise<string[]> {
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", POPULAR_KEY).maybeSingle();
  const old = ((hit?.payload as { ids?: string[] } | undefined)?.ids ?? []).filter((x) => typeof x === "string");
  const current = (hit?.payload as { v?: number } | undefined)?.v === POPULAR_VERSION;
  if (hit && current && Date.now() - Date.parse(hit.updated_at) < POPULAR_TTL_MS) return old;
  // Önce işaretle: aynı anda açanlar ya da süren bir hata kotayı tekrar tekrar harcamasın (yarın yeniden denenir).
  const retry = new Date(Date.now() - POPULAR_TTL_MS + 24 * 3600_000).toISOString();
  await db
    .from("home_cache")
    .upsert({ key: POPULAR_KEY, payload: { v: POPULAR_VERSION, ids: current ? old : [] }, updated_at: retry });
  try {
    const items = await knownChannels();
    if (items.length === 0) return old;
    const { data, error } = await db.rpc("upsert_media_batch", { p_source: "youtube", p_items: items });
    if (error) throw error;
    const byExternal = new Map(
      (data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]),
    );
    const ids = items.flatMap((x) => byExternal.get(x.external_id) ?? []);
    await db
      .from("home_cache")
      .upsert({ key: POPULAR_KEY, payload: { v: POPULAR_VERSION, ids }, updated_at: new Date().toISOString() });
    return ids;
  } catch (e) {
    console.warn("Çok izlenen kanallar:", e);
    return old;
  }
}

/** Çok izlenen kanallar ile katalogdaki büyük kanalların bu haftaki videoları (RSS, kota harcamaz). */
async function channels(db: SupabaseClient, from: string, to: string): Promise<DayItem[]> {
  const fields = "id, title, poster_url, metadata";
  const ids = await popularIds(db);
  const [popular, catalog] = await Promise.all([
    ids.length ? db.from("media_items").select(fields).in("id", ids) : { data: [], error: null },
    db
      .from("media_items")
      .select(fields)
      .eq("type", "youtube")
      .eq("metadata->>yt_kind", "channel")
      .gte("metadata->vote_count", MIN_CHANNEL_SCORE)
      .limit(200),
  ]);
  if (popular.error || catalog.error) throw popular.error ?? catalog.error;
  const order = new Map(ids.map((id, i) => [id, i]));
  const first = (popular.data as ChannelRow[]).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const rest = mainChannels(
    (catalog.data as ChannelRow[]).filter((c) => !order.has(c.id)),
    CHANNELS,
  );
  const lists = await Promise.allSettled(
    [...first.filter((c) => typeof c.metadata.yt_channel_id === "string"), ...rest].map(async (c) =>
      channelDays(c, await channelRecentVideos(String(c.metadata.yt_channel_id)), from, to),
    ),
  );
  return interleave(lists.map((l) => (l.status === "fulfilled" ? l.value : [])));
}

async function loadWeek(db: SupabaseClient, monday: string): Promise<DayItem[]> {
  const key = PREFIX + monday;
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", key).maybeSingle();
  const today = todayTr();
  const ttl = monday === weekStart(today) ? THIS_WEEK_TTL_MS : TTL_MS;
  if (hit && Date.now() - Date.parse(hit.updated_at) < ttl) return hit.payload.items as DayItem[];

  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const sunday = days[6];
  const popular = (l: DatedRelease[]) =>
    l.sort((a, b) => Number(b.item.metadata.popularity ?? 0) - Number(a.item.metadata.popularity ?? 0));
  const movies = async (label: "theater" | "digital") =>
    store(db, "tmdb", popular((await Promise.all(days.map((d) => tmdbMoviesOn(d, label)))).flat()));
  const recent = monday <= today && sunday >= addDays(today, -RECENT_DAYS);
  const parts = await Promise.allSettled([
    tmdbTvAiring(monday, sunday).then((l) => store(db, "tmdb", popular(l))),
    movies("digital"),
    movies("theater"),
    anilistAiring(monday, sunday).then((l) => store(db, "anilist", l)),
    igdbReleasedBetween(monday, sunday, today).then((l) => store(db, "igdb", l)),
    recent ? podcastsOutBetween(monday, sunday).then((l) => store(db, "itunes", l)) : [],
    recent ? channels(db, monday, sunday) : [],
  ]);
  const failed = parts.filter((p) => p.status === "rejected");
  for (const f of failed) console.warn(`Çıkanlar ${monday}:`, f.reason);
  // Kaynakların çoğu yanıt vermediyse eldeki eski liste daha iyidir.
  if (failed.length >= 4) {
    if (hit) return hit.payload.items as DayItem[];
    throw new Error("kaynaklar yanıt vermedi");
  }
  const items = interleave(parts.map((p) => (p.status === "fulfilled" ? p.value : [])));
  const updated = new Date(Date.now() - (failed.length ? ttl - RETRY_MS : 0)).toISOString();
  await db.from("home_cache").upsert({ key, payload: { items }, updated_at: updated });
  // Bakılmayan haftalar birikmesin (TMDB verisi en fazla 6 ay saklanabilir).
  await db
    .from("home_cache")
    .delete()
    .like("key", "day_releases:%")
    .lt("updated_at", new Date(Date.now() - 7 * 86400_000).toISOString());
  return items;
}

Deno.serve(
  withLang(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const db = adminClient();
    const userId = await getUserId(req, db);
    if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
    const limited = await rateLimited(db, userId, "day-releases", 40, 60);
    if (limited) return limited;

    const { date } = (await req.json().catch(() => ({}))) as { date?: unknown };
    const today = todayTr();
    if (!validDay(date, today)) return json({ error: L("Geçersiz tarih", "Invalid date") }, 400);
    try {
      // Önceki 6 gün bir önceki haftaya sarkabilir; gelecek günlerde yalnızca o hafta yeter.
      const mondays = [...new Set([weekStart(date), ...(date > today ? [] : [weekStart(addDays(date, -6))])])];
      const items = interleave(await Promise.all(mondays.map((m) => loadWeek(db, m))));
      const { day, week } = pickDay(items, date, today);
      return json({ day: day.map(withTitles), week: week.map(withTitles) });
    } catch (e) {
      console.error("day-releases:", e);
      return json({ error: L("Şu an yüklenemedi", "Couldn't load right now") }, 502);
    }
  }),
);
