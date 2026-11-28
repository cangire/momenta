// Reels: dikey kaydırılan kısa videolar. Film / dizi / anime / oyun fragmanları (TMDB, AniList, IGDB),
// Sizden gelenler'deki YouTube bağlantılı eserler ve araya kitap kartları. Önce sana özel öneriler, sonra
// yakında çıkacaklar ve popülerler. Fragman anahtarları media_items.metadata'da önbelleğe alınır (30 gün).

import { anilistTrailerKey } from "../_shared/anilist.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { igdbTrailerKey } from "../_shared/igdb.ts";
import { tmdbTrailerKey } from "../_shared/tmdb.ts";

const TRAILER_TTL_MS = 30 * 86400_000;
const MAX = 40;

type Source = "for_you" | "upcoming" | "popular" | "creation" | "book";

interface Reel {
  mediaId: string;
  type: string;
  title: string;
  posterUrl: string | null;
  year: number | null;
  youtubeId: string | null;
  source: Source;
  reason: string;
  overview: string | null;
  creationId: string | null;
  releaseDate: string | null;
  myStatus: string | null;
}

interface MediaRow {
  id: string;
  type: string;
  title: string;
  poster_url: string | null;
  year: number | null;
  metadata: Record<string, unknown> | null;
}

/** YouTube bağlantısından video kimliği. */
function youtubeId(url: string | null): string | null {
  if (!url) return null;
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(url);
  return m ? m[1] : null;
}

async function trailerFor(m: MediaRow): Promise<string | null> {
  const meta = m.metadata ?? {};
  const tmdbId = Number(meta.tmdb_id);
  if (Number.isFinite(tmdbId) && tmdbId > 0) {
    return tmdbTrailerKey(meta.tmdb_type === "movie" ? "movie" : "tv", tmdbId);
  }
  if (typeof meta.anilist_id === "number") return anilistTrailerKey(meta.anilist_id);
  if (typeof meta.igdb_id === "number") return igdbTrailerKey(meta.igdb_id);
  return null;
}

/** En fazla `n` işi aynı anda çalıştır. */
async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: "Giriş gerekli" }, 401);
  const limited = await rateLimited(db, userId, "reels", 20, 600);
  if (limited) return limited;

  // 1) Adaylar
  const [{ data: sugg }, { data: shelves }, { data: creations }, { data: lib }] = await Promise.all([
    db.from("suggestion_cache").select("payload").eq("user_id", userId).maybeSingle(),
    db.from("home_cache").select("key, payload"),
    db
      .from("creations")
      .select("id, kind, title, description, cover_url, link_url, media_id, release_date, user_id")
      .not("link_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(15),
    db.from("user_library").select("media_id, status").eq("user_id", userId),
  ]);
  const myStatus = new Map((lib ?? []).map((r) => [r.media_id as string, r.status as string]));

  const picks: { id: string; source: Source; reason: string }[] = [];
  const seen = new Set<string>();
  const add = (id: string | undefined, source: Source, reason: string) => {
    if (!id || seen.has(id) || myStatus.get(id) === "completed") return;
    seen.add(id);
    picks.push({ id, source, reason });
  };

  for (const s of ((sugg?.payload ?? []) as { id: string; reason: string }[]).slice(0, 16)) {
    add(s.id, "for_you", s.reason || "Sana özel");
  }
  const shelf = (key: string) =>
    ((shelves ?? []).find((s) => s.key === key)?.payload as { items: { id: string }[] } | undefined)?.items ?? [];
  for (const key of ["upcoming_movies", "upcoming_games", "upcoming_tv", "upcoming_anime"]) {
    for (const i of shelf(key).slice(0, 5)) add(i.id, "upcoming", "Yakında");
  }
  for (const key of ["movies", "tv", "games", "anime"]) {
    for (const i of shelf(key).slice(0, 4)) add(i.id, "popular", "Popüler");
  }
  for (const i of shelf("books").slice(0, 4)) add(i.id, "book", "Gündemdeki kitap");

  // Sizden gelenler: YouTube bağlantılı eserler (engellenenler hariç).
  const { data: blocks } = await db
    .from("blocks")
    .select("blocker_id, blocked_id")
    .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
  const blocked = new Set((blocks ?? []).flatMap((b) => [b.blocker_id, b.blocked_id]));
  const creationReels: Reel[] = (creations ?? [])
    .filter((c) => youtubeId(c.link_url) && c.media_id && !blocked.has(c.user_id))
    .slice(0, 8)
    .map((c) => ({
      mediaId: c.media_id!,
      type: "creation",
      title: c.title,
      posterUrl: c.cover_url,
      year: null,
      youtubeId: youtubeId(c.link_url),
      source: "creation",
      reason: "Sizden gelenler",
      overview: c.description,
      creationId: c.id,
      releaseDate: c.release_date,
      myStatus: myStatus.get(c.media_id!) ?? null,
    }));

  // 2) İçerik bilgileri ve fragmanlar
  const ids = picks.map((p) => p.id);
  const { data: media } = ids.length
    ? await db.from("media_items").select("id, type, title, poster_url, year, metadata").in("id", ids)
    : { data: [] };
  const byId = new Map(((media ?? []) as MediaRow[]).map((m) => [m.id, m]));
  const keys = new Map<string, string | null>();
  const toFetch: MediaRow[] = [];
  for (const p of picks) {
    const m = byId.get(p.id);
    if (!m || p.source === "book") continue;
    const meta = m.metadata ?? {};
    const checked = typeof meta.trailer_checked_at === "string" ? Date.parse(meta.trailer_checked_at) : 0;
    if (Date.now() - checked < TRAILER_TTL_MS) keys.set(m.id, (meta.trailer_key as string | null) ?? null);
    else toFetch.push(m);
  }
  const started = Date.now();
  await pool(toFetch.slice(0, 30), 6, async (m) => {
    if (Date.now() - started > 15_000) return;
    try {
      const key = await trailerFor(m);
      keys.set(m.id, key);
      await db
        .from("media_items")
        .update({ metadata: { ...(m.metadata ?? {}), trailer_key: key, trailer_checked_at: new Date().toISOString() } })
        .eq("id", m.id);
    } catch (e) {
      console.warn("Fragman alınamadı:", m.title, String(e).slice(0, 100));
    }
  });

  const mediaReels: Reel[] = [];
  for (const p of picks) {
    const m = byId.get(p.id);
    if (!m) continue;
    const key = keys.get(m.id) ?? null;
    if (p.source !== "book" && !key) continue;
    const meta = m.metadata ?? {};
    mediaReels.push({
      mediaId: m.id,
      type: m.type,
      title: m.title,
      posterUrl: m.poster_url,
      year: m.year,
      youtubeId: key,
      source: p.source,
      reason: p.reason,
      overview: typeof meta.overview === "string" ? meta.overview.slice(0, 300) : null,
      creationId: null,
      releaseDate: typeof meta.release_date === "string" ? meta.release_date : null,
      myStatus: myStatus.get(m.id) ?? null,
    });
  }

  // 3) Karıştır: her 4 videodan sonra bir eser ya da kitap; kaynak sırası korunur.
  const videos = mediaReels.filter((r) => r.source !== "book");
  const extras = [...creationReels, ...mediaReels.filter((r) => r.source === "book")];
  const out: Reel[] = [];
  while ((videos.length || extras.length) && out.length < MAX) {
    out.push(...videos.splice(0, 4));
    if (extras.length) out.push(extras.shift()!);
  }
  return json({ reels: out.slice(0, MAX) });
});
