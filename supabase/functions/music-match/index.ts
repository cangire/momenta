// İçe aktarma eşleştirmesi: Spotify veri dosyası / YouTube Music (Google Takeout) listelerini
// katalogla eşleştirir. Şarkı ve albümler Deezer'dan, podcastler iTunes'tan, sanatçılar Deezer'dan.
// Uygulama listeyi küçük partiler hâlinde yollar (ilerleme göstermek ve zaman aşımına düşmemek için).

import { matchAlbum, matchArtist, matchTrack } from "../_shared/deezer.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { matchPodcast } from "../_shared/itunes.ts";
import type { CatalogItem } from "../_shared/tmdb.ts";
import { withLang, L } from "../_shared/i18n.ts";

const MAX = { tracks: 60, albums: 40, shows: 12, artists: 40 };
const CONCURRENCY = 6;

interface Body {
  tracks?: { title: string; artist: string }[];
  albums?: { title: string; artist: string }[];
  shows?: { name: string; publisher?: string | null }[];
  artists?: { name: string }[];
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Sırayı koruyarak sınırlı eşzamanlılıkla çalıştır; hata veren öğe null olur. */
async function pool<I, O>(items: I[], fn: (i: I) => Promise<O | null>): Promise<(O | null)[]> {
  const out: (O | null)[] = new Array(items.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch (e) {
          console.warn("Eşleştirme hatası:", e);
        }
      }
    }),
  );
  return out;
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  // Yalnızca oturum açmış kullanıcılar (dış API kotalarını korumak için).
  const limitDb = db;
  const limitUser = await getUserId(req, limitDb);
  if (!limitUser) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(limitDb, limitUser, "music-match", 60, 600);
  if (limited) return limited;

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  const tracks = (body.tracks ?? []).slice(0, MAX.tracks).map((t) => ({ title: str(t.title), artist: str(t.artist) }));
  const albums = (body.albums ?? []).slice(0, MAX.albums).map((a) => ({ title: str(a.title), artist: str(a.artist) }));
  const shows = (body.shows ?? [])
    .slice(0, MAX.shows)
    .map((s) => ({ name: str(s.name), publisher: str(s.publisher) || null }));
  const artists = (body.artists ?? []).slice(0, MAX.artists).map((a) => ({ name: str(a.name, 200) }));

  const [trackHits, albumHits, showHits, artistHits] = await Promise.all([
    pool(tracks, (t) => (t.title && t.artist ? matchTrack(t.title, t.artist) : Promise.resolve(null))),
    pool(albums, (a) => (a.title && a.artist ? matchAlbum(a.title, a.artist) : Promise.resolve(null))),
    pool(shows, (s) => (s.name ? matchPodcast(s.name, s.publisher) : Promise.resolve(null))),
    pool(artists, (a) => (a.name ? matchArtist(a.name) : Promise.resolve(null))),
  ]);

  const upsert = async (source: string, items: CatalogItem[]) => {
    const unique = [...new Map(items.map((i) => [i.external_id, i])).values()];
    if (unique.length === 0) return new Map<string, string>();
    const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: unique });
    if (error) throw error;
    return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
  };

  try {
    const musicItems = [...trackHits, ...albumHits].filter((x): x is CatalogItem => !!x);
    const podcastItems = showHits.filter((x): x is CatalogItem => !!x);
    const [musicIds, podcastIds] = await Promise.all([upsert("deezer", musicItems), upsert("itunes", podcastItems)]);

    const toResult = (item: CatalogItem | null, ids: Map<string, string>) =>
      item && ids.get(item.external_id)
        ? {
            id: ids.get(item.external_id),
            type: item.type,
            title: item.title,
            originalTitle: item.original_title,
            year: item.year,
            posterUrl: item.poster_url,
            genres: item.genres,
            voteAverage: null,
            voteCount: 0,
          }
        : null;

    return json({
      tracks: trackHits.map((h) => toResult(h, musicIds)),
      albums: albumHits.map((h) => toResult(h, musicIds)),
      shows: showHits.map((h) => toResult(h, podcastIds)),
      artists: artistHits,
    });
  } catch (e) {
    console.error(e);
    return json({ error: L("Eşleştirme yapılamadı", "Couldn't match the tracks") }, 500);
  }
}));
