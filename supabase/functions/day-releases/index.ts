// Takvim: seçilen günde (gün boşsa önceki günlerde) çıkan bilinen filmler, diziler, animeler ve oyunlar.
// Kaynaklar hafta hafta home_cache'te 12 saat tutulur; içerikler media_items'a yazılır ki tek dokunuşla eklenebilsin.
// Anime: AniList'e yeni sorgu yok (docs/third-party-terms.md); "Yakında" rafından veritabanına girmiş tarihler okunur.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { addDays, type DayItem, interleave, pickDay, validDay, weekStart, worthShowing } from "../_shared/day-releases.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { L, titleNames, withLang, withTitles } from "../_shared/i18n.ts";
import { igdbReleasedBetween } from "../_shared/igdb.ts";
import { type DatedRelease, tmdbMoviesOn, tmdbTvStarting } from "../_shared/tmdb.ts";

const TTL_MS = 12 * 60 * 60 * 1000;
/** Bir kaynak yanıt vermediyse eksik liste yarım saat sonra yeniden denenir. */
const RETRY_MS = 30 * 60 * 1000;
const PREFIX = "day_releases:";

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
      },
    ];
  });
}

async function anime(db: SupabaseClient, from: string, to: string): Promise<DayItem[]> {
  const { data, error } = await db
    .from("media_items")
    .select("id, type, title, original_title, poster_url, metadata")
    .eq("type", "anime")
    .gte("metadata->>release_date", from)
    .lte("metadata->>release_date", to)
    .not("poster_url", "is", null)
    .limit(100);
  if (error) throw error;
  return (data ?? [])
    .sort((a, b) => Number(b.metadata?.vote_count ?? 0) - Number(a.metadata?.vote_count ?? 0))
    .slice(0, 20)
    .map((m) => ({
      id: m.id,
      type: m.type,
      title: m.title,
      originalTitle: m.original_title,
      names: titleNames(m.metadata),
      posterUrl: m.poster_url,
      date: m.metadata.release_date,
      label: "series" as const,
    }));
}

async function loadWeek(db: SupabaseClient, monday: string): Promise<DayItem[]> {
  const key = PREFIX + monday;
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", key).maybeSingle();
  if (hit && Date.now() - Date.parse(hit.updated_at) < TTL_MS) return hit.payload.items as DayItem[];

  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const sunday = days[6];
  const popular = (l: DatedRelease[]) =>
    l.sort((a, b) => Number(b.item.metadata.popularity ?? 0) - Number(a.item.metadata.popularity ?? 0));
  const movies = async (label: "theater" | "digital") =>
    store(db, "tmdb", popular((await Promise.all(days.map((d) => tmdbMoviesOn(d, label)))).flat()));
  const parts = await Promise.allSettled([
    movies("digital"),
    movies("theater"),
    tmdbTvStarting(monday, sunday).then((l) => store(db, "tmdb", popular(l))),
    anime(db, monday, sunday),
    igdbReleasedBetween(monday, sunday, todayTr()).then((l) => store(db, "igdb", l)),
  ]);
  const failed = parts.filter((p) => p.status === "rejected");
  for (const f of failed) console.warn(`Çıkanlar ${monday}:`, f.reason);
  // Kaynakların çoğu yanıt vermediyse eldeki eski liste daha iyidir.
  if (failed.length >= 3) {
    if (hit) return hit.payload.items as DayItem[];
    throw new Error("kaynaklar yanıt vermedi");
  }
  const items = interleave(parts.map((p) => (p.status === "fulfilled" ? p.value : [])));
  const updated = new Date(Date.now() - (failed.length ? TTL_MS - RETRY_MS : 0)).toISOString();
  await db.from("home_cache").upsert({ key, payload: { items }, updated_at: updated });
  // Bakılmayan haftalar birikmesin (TMDB verisi en fazla 6 ay saklanabilir).
  await db
    .from("home_cache")
    .delete()
    .like("key", `${PREFIX}%`)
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
