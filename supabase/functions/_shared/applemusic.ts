// Müzik: Apple'ın iTunes Search API'si (anahtarsız). Şarkı / albüm / sanatçı araması, albüm şarkı listesi, 30 sn
// önizlemeler (Apple'ın verdiği linkler, Apple Music bağlantısıyla gösterilir), sanatçının popüler şarkıları ve
// albümleri, Apple Music ülke listeleri (RSS). Deezer'ın yerine: Deezer API ticari kullanıma ve önizlemelerin widget
// dışında çalınmasına izin vermiyor.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { L, region } from "./i18n.ts";
import { nameMatchScore, normalize, titleMatchScore } from "./text.ts";
import type { CatalogItem } from "./tmdb.ts";
import { providerAlert } from "./provider-alert.ts";

const TIMEOUT_MS = 6000;
const SEARCH_CACHE_MS = 6 * 60 * 60 * 1000;

/** Mağaza: isteğin bölgesi (sarılmamış çağrılarda TR). */
const store = () => region().toLowerCase();

async function get<T>(url: string, timeoutMs = TIMEOUT_MS): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  await providerAlert("itunes", res);
  if (!res.ok) throw new Error(`iTunes hatası: ${res.status}`);
  return (await res.json()) as T;
}

export interface ItSong {
  wrapperType: "track";
  kind?: string;
  trackId: number;
  trackName: string;
  artistId: number;
  artistName: string;
  collectionId: number;
  collectionName: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
  trackNumber?: number;
  discNumber?: number;
  trackCount?: number;
  collectionViewUrl?: string;
  releaseDate?: string;
  trackViewUrl?: string;
  primaryGenreName?: string;
}
export interface ItAlbum {
  wrapperType: "collection";
  collectionId: number;
  collectionName: string;
  artistId?: number;
  artistName: string;
  artworkUrl100?: string;
  trackCount?: number;
  releaseDate?: string;
  collectionViewUrl?: string;
  primaryGenreName?: string;
  copyright?: string;
}
interface ItArtist {
  wrapperType: "artist";
  artistId: number;
  artistName: string;
  artistLinkUrl?: string;
  primaryGenreName?: string;
}

const yearOf = (d?: string) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const art = (u?: string, size = 600) => (u ? u.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`) : null);

/** "Karma - Single" → { title: "Karma", kind: "Single" } */
export function albumTitle(name: string): { title: string; kind: "Albüm" | "Single" | "EP" } {
  const m = name.match(/^(.*?)\s+-\s+(Single|EP)$/);
  return m ? { title: m[1], kind: m[2] as "Single" | "EP" } : { title: name, kind: "Albüm" };
}

export function albumItem(a: ItAlbum): CatalogItem {
  const { title, kind } = albumTitle(a.collectionName);
  return {
    external_id: `am-album:${a.collectionId}`,
    type: "music",
    title,
    original_title: a.artistName, // ikinci satırda sanatçı
    year: yearOf(a.releaseDate),
    poster_url: art(a.artworkUrl100),
    genres: [kind],
    metadata: {
      apple_music_id: a.collectionId,
      music_kind: "album",
      apple_artist_id: a.artistId ?? null,
      artists: [a.artistName],
      apple_url: a.collectionViewUrl ?? null,
      track_count: a.trackCount ?? null,
    },
  };
}

export function trackItem(t: ItSong): CatalogItem {
  return {
    external_id: `am-track:${t.trackId}`,
    type: "music",
    title: t.trackName,
    original_title: t.artistName,
    year: yearOf(t.releaseDate),
    poster_url: art(t.artworkUrl100),
    // İlk etiket biçim ("Şarkı"), ikincisi müzik türü (kişi önerilerinde "aynı tür müzik" bununla bulunur).
    genres: t.primaryGenreName ? ["Şarkı", t.primaryGenreName] : ["Şarkı"],
    metadata: {
      apple_music_id: t.trackId,
      music_kind: "track",
      apple_artist_id: t.artistId,
      apple_album_id: t.collectionId,
      artists: [t.artistName],
      album_title: albumTitle(t.collectionName).title,
      preview_url: t.previewUrl ?? null,
      duration_sec: t.trackTimeMillis ? Math.round(t.trackTimeMillis / 1000) : null,
      apple_url: t.trackViewUrl ?? null,
    },
  };
}

export interface MusicSearchItem {
  item: CatalogItem;
  score: number;
}

/** Baştaki "The" olmadan da karşılaştır ("The Dark Side of the Moon" ↔ "dark side of the moon"). */
const titleScore = (title: string, query: string) =>
  titleMatchScore([title, title.replace(/^the\s+/i, "")], query.replace(/^the\s+/i, ""));

/** Başlık ya da sanatçı eşleşmesi; "tarkan kuzu kuzu" gibi sanatçı + başlık birlikte yazılan aramalar da. */
export const musicMatch = (title: string, artist: string, query: string) =>
  Math.max(
    titleScore(title, query) + nameMatchScore(artist, query),
    titleMatchScore([`${artist} ${title}`, `${title} ${artist}`], query),
  );

/** Şarkının albümü (albüm araması popülerliği bilmiyor; popüler şarkıların albümleri daha iyi aday). */
function songAlbum(t: ItSong): ItAlbum {
  return {
    wrapperType: "collection",
    collectionId: t.collectionId,
    collectionName: t.collectionName,
    artistId: t.artistId,
    artistName: t.artistName,
    artworkUrl100: t.artworkUrl100,
    trackCount: t.trackCount,
    releaseDate: t.releaseDate,
    collectionViewUrl: t.collectionViewUrl?.replace(/\?.*$/, ""),
    primaryGenreName: t.primaryGenreName,
  };
}

async function cached<T>(db: SupabaseClient | null, key: string, load: () => Promise<T>): Promise<T> {
  if (!db) return load();
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", key).maybeSingle();
  if (hit && Date.now() - Date.parse(hit.updated_at) < SEARCH_CACHE_MS) return (hit.payload as { v: T }).v;
  const v = await load();
  await db.from("home_cache").upsert({ key, payload: { v }, updated_at: new Date().toISOString() });
  return v;
}

const searchUrl = (entity: string, term: string, limit: number, cc = store()) =>
  `https://itunes.apple.com/search?media=music&entity=${entity}&country=${cc}&limit=${limit}&term=${encodeURIComponent(term)}`;

/**
 * Albüm ve şarkı araması (her birinden en fazla 4). Ne başlığı ne sanatçısı eşleşenler elenir. iTunes popülerlik
 * vermiyor: sıra (Apple'ın alaka + popülerlik sırası) puana katılır. 6 saat önbellekli (iTunes dakikada ~20 istek).
 */
export async function searchMusic(db: SupabaseClient | null, query: string): Promise<MusicSearchItem[]> {
  const cc = store();
  const q = query.toLocaleLowerCase("tr").trim();
  const [albums, songs] = await Promise.all([
    cached(db, `am_albums:${cc}:${q}`.slice(0, 200), () =>
      get<{ results: ItAlbum[] }>(searchUrl("album", query, 10, cc)).then((r) => r.results),
    ),
    cached(db, `am_songs:${cc}:${q}`.slice(0, 200), () =>
      get<{ results: ItSong[] }>(searchUrl("song", query, 15, cc)).then((r) => r.results),
    ),
  ]);
  const songList = songs.filter((t) => t.wrapperType === "track" && t.kind === "song");
  // Albüm adayları: popüler şarkıların albümleri (sıra = şarkı sırası) + albüm araması.
  const candidates = new Map<number, { a: ItAlbum; rank: number }>();
  songList.forEach((t, i) => {
    if (!candidates.has(t.collectionId)) candidates.set(t.collectionId, { a: songAlbum(t), rank: i * 0.12 });
  });
  albums
    .filter((a) => a.wrapperType === "collection")
    .forEach((a, i) => {
      const cur = candidates.get(a.collectionId);
      if (!cur || i * 0.2 < cur.rank) candidates.set(a.collectionId, { a, rank: i * 0.2 });
    });
  const albumResults = [...candidates.values()]
    .map(({ a, rank }) => {
      const { title, kind } = albumTitle(a.collectionName);
      const match = musicMatch(title, a.artistName, query);
      // Tam albümler single'lardan önde.
      return { item: albumItem(a), match, title, score: match + 1.5 + (kind === "Albüm" ? 0.5 : 0) - rank };
    })
    // Şarkı adıyla aynı single, şarkının kendisiyle yinelenmesin.
    .filter((r) => r.match > 0 && (r.item.genres[0] === "Albüm" || titleScore(r.title, query) < 2))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  // Aynı şarkının farklı yüklemeleri (single / albüm / derleme): ilkini (en alakalı) tut.
  const seen = new Set<string>();
  const trackResults = songList
    .map((t, i) => {
      const match = musicMatch(t.trackName, t.artistName, query);
      return { item: trackItem(t), match, score: match + 0.9 - i * 0.08 };
    })
    .filter((r) => r.match > 0)
    .sort((a, b) => b.score - a.score)
    .filter((r) => {
      const key = `${normalize(r.item.title).replace(/[ıi]/g, "i").replace(/ş/g, "s")}|${r.item.original_title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 4);

  return [...albumResults, ...trackResults].map(({ item, score }) => ({ item, score }));
}

export interface ArtistResult {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  knownFor: string | null;
  score: number;
}

/** Sanatçı araması: tam ad eşleşmesi (ya da ilk sonuçta kısmi). Fotoğraf sanatçı sayfasında yüklenir. */
export async function searchArtists(db: SupabaseClient | null, query: string): Promise<ArtistResult[]> {
  const cc = store();
  const data = await cached(db, `am_artists:${cc}:${query.toLocaleLowerCase("tr").trim()}`.slice(0, 200), () =>
    get<{ results: ItArtist[] }>(searchUrl("musicArtist", query, 4, cc)).then((r) => r.results),
  );
  return data
    .filter((a, i) => {
      const m = nameMatchScore(a.artistName, query);
      return m === 2 || (m === 1 && i === 0);
    })
    .slice(0, 2)
    .map((a) => ({
      id: `am:${a.artistId}`,
      name: a.artistName,
      role: L("Sanatçı", "Artist"),
      photoUrl: null,
      knownFor: a.primaryGenreName ?? null,
      score: nameMatchScore(a.artistName, query) + 1,
    }));
}

export interface MusicDetail {
  overview: string | null;
  genres: string[];
  year: number | null;
  posterUrl: string | null;
  durationSec: number | null;
  previewUrl: string | null;
  /**
   * Kimlikler negatif: eski uygulama sürümleri çalmadan önce Deezer'a "/track/{id}" soruyor; negatif kimlik orada
   * hata verir ve uygulama buradaki Apple önizlemesine düşer (başka bir Deezer şarkısıyla karışmaz).
   */
  tracks: { id: number; position: number; title: string; durationSec: number; previewUrl: string | null }[];
  artist: { id: number; name: string } | null;
  links: { provider: string; url: string }[];
}

/** Apple Music sayfası + diğer platformlarda arama. */
function listenLinks(title: string, artist: string | null, appleUrl: string | null) {
  const q = encodeURIComponent([artist, title].filter(Boolean).join(" "));
  return [
    { provider: "Apple Music", url: appleUrl ?? `https://music.apple.com/${store()}/search?term=${q}` },
    { provider: "Spotify", url: `https://open.spotify.com/search/${q}` },
    { provider: "YouTube Music", url: `https://music.youtube.com/search?q=${q}` },
  ];
}

const lookup = <T>(params: string) => get<{ results: T[] }>(`https://itunes.apple.com/lookup?${params}&country=${store()}`);

export async function getMusicDetail(kind: "album" | "track", id: number): Promise<MusicDetail> {
  if (kind === "album") {
    const { results } = await lookup<ItAlbum | ItSong>(`id=${id}&entity=song&limit=200`);
    const a = results.find((r): r is ItAlbum => r.wrapperType === "collection");
    if (!a) throw new Error("Albüm bulunamadı");
    const songs = results
      .filter((r): r is ItSong => r.wrapperType === "track")
      .sort((x, y) => (x.discNumber ?? 1) - (y.discNumber ?? 1) || (x.trackNumber ?? 0) - (y.trackNumber ?? 0));
    const total = songs.reduce((s, t) => s + (t.trackTimeMillis ?? 0), 0);
    const { title } = albumTitle(a.collectionName);
    return {
      // Apple'ın trackCount'u dinlenemeyen / video parçaları da sayıyor: listedeki şarkılar sayılır.
      overview: [a.copyright ?? null, songs.length ? `${songs.length} şarkı` : null].filter(Boolean).join(" · ") || null,
      genres: a.primaryGenreName ? [a.primaryGenreName] : [albumTitle(a.collectionName).kind],
      year: yearOf(a.releaseDate),
      posterUrl: art(a.artworkUrl100),
      durationSec: total ? Math.round(total / 1000) : null,
      previewUrl: null,
      tracks: songs.map((t, i) => ({
        id: -t.trackId,
        position: i + 1,
        title: t.trackName,
        durationSec: Math.round((t.trackTimeMillis ?? 0) / 1000),
        previewUrl: t.previewUrl ?? null,
      })),
      artist: a.artistId ? { id: a.artistId, name: a.artistName } : null,
      links: listenLinks(title, a.artistName, a.collectionViewUrl ?? null),
    };
  }
  const { results } = await lookup<ItSong>(`id=${id}`);
  const t = results.find((r) => r.wrapperType === "track");
  if (!t) throw new Error("Şarkı bulunamadı");
  return {
    overview: `“${albumTitle(t.collectionName).title}” albümünden`,
    genres: t.primaryGenreName ? ["Şarkı", t.primaryGenreName] : ["Şarkı"],
    year: yearOf(t.releaseDate),
    posterUrl: art(t.artworkUrl100),
    durationSec: t.trackTimeMillis ? Math.round(t.trackTimeMillis / 1000) : null,
    previewUrl: t.previewUrl ?? null,
    tracks: [],
    artist: { id: t.artistId, name: t.artistName },
    links: listenLinks(t.trackName, t.artistName, t.trackViewUrl ?? null),
  };
}

export interface ArtistDetail {
  name: string;
  photoUrl: string | null;
  genre: string | null;
  topTracks: CatalogItem[];
  albums: CatalogItem[];
}

/** Sanatçı fotoğrafı: iTunes API vermiyor; Apple Music sayfasının paylaşım görseli (kare kırpılır). */
async function artistPhoto(url: string | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== "music.apple.com") return null;
    u.search = "";
    const res = await fetch(u, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/<meta property="og:image" content="([^"]+)"/);
    const img = m?.[1] ?? null;
    // Sanatçı görseli yoksa Apple genel bir logo verir: kullanma.
    if (!img || !/AMCArtistImages|\/Music\d*\//.test(img)) return null;
    return img.replace(/\/\d+x\d+\w*\.(png|jpg)$/, "/600x600cc.jpg");
  } catch {
    return null;
  }
}

export async function getArtist(id: number): Promise<ArtistDetail> {
  const [songs, albums] = await Promise.all([
    lookup<ItArtist | ItSong>(`id=${id}&entity=song&limit=10&sort=popular`),
    lookup<ItArtist | ItAlbum>(`id=${id}&entity=album&limit=100&sort=recent`),
  ]);
  const artist = songs.results.find((r): r is ItArtist => r.wrapperType === "artist");
  if (!artist) throw new Error("Sanatçı bulunamadı");
  const photo = await artistPhoto(artist.artistLinkUrl);
  const albumItems = albums.results
    .filter((r): r is ItAlbum => r.wrapperType === "collection")
    .map(albumItem)
    // En yeni önce; albümler single'lardan önce.
    .sort(
      (a, b) =>
        Number(b.genres[0] === "Albüm") - Number(a.genres[0] === "Albüm") || (b.year ?? 0) - (a.year ?? 0),
    );
  return {
    name: artist.artistName,
    photoUrl: photo,
    genre: artist.primaryGenreName ?? null,
    topTracks: songs.results.filter((r): r is ItSong => r.wrapperType === "track").map(trackItem),
    albums: albumItems,
  };
}

/** Sanatçının popüler şarkıları (öneriler: iTunes benzer sanatçı vermiyor). */
export async function artistTopTracks(id: number, limit = 6): Promise<CatalogItem[]> {
  const { results } = await lookup<ItArtist | ItSong>(`id=${id}&entity=song&limit=${limit}&sort=popular`);
  return results.filter((r): r is ItSong => r.wrapperType === "track").map(trackItem);
}

/** Apple Music'in ülke listesi (en çok çalınanlar); ülke listesi yoksa ABD. Ayrıntılar tek lookup isteğiyle. */
/** Ana sanatçı: "BLOK3 & Motive", "X feat. Y", "X, Y" → "blok3" / "x". */
export function leadArtist(name: string): string {
  return name.split(/\s*(?:&|,|\bfeat\.?|\bft\.|\bve\b)\s*/i)[0].trim().toLowerCase() || name.toLowerCase();
}

/** Liste sırası korunarak her ana sanatçıdan en fazla `perArtist` şarkı (bir sanatçı listeyi doldurmasın). */
export function capPerArtist<T>(list: T[], artistOf: (t: T) => string, perArtist = 2, limit = 20): T[] {
  const count = new Map<string, number>();
  const out: T[] = [];
  for (const t of list) {
    const a = leadArtist(artistOf(t));
    const n = count.get(a) ?? 0;
    if (n >= perArtist) continue;
    count.set(a, n + 1);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

/** Ülkenin en çok çalınanları: ilk 100'den sanatçı başına en fazla 2, toplam 20 şarkı. */
export async function topChart(region: string): Promise<{ items: CatalogItem[]; country: string }> {
  let cc = region.toLowerCase();
  type Feed = { feed: { results: { id: string; artistName?: string }[] } };
  const feed = (c: string) =>
    get<Feed>(`https://rss.marketingtools.apple.com/api/v2/${c}/music/most-played/100/songs.json`, 12_000);
  let f: Feed;
  try {
    // Apple bazen bir anlık HTML döndürüyor: ABD listesine düşmeden önce bir kez daha dene.
    f = await feed(cc).catch(() => feed(cc));
  } catch {
    cc = "us";
    f = await feed(cc);
  }
  const ids = capPerArtist(
    f.feed.results.filter((r) => /^\d+$/.test(r.id)),
    (r) => r.artistName ?? r.id,
  ).map((r) => r.id);
  if (!ids.length) return { items: [], country: cc };
  const { results } = await get<{ results: ItSong[] }>(
    `https://itunes.apple.com/lookup?id=${ids.join(",")}&country=${cc}`,
    12_000,
  );
  const byId = new Map(results.filter((r) => r.wrapperType === "track").map((r) => [String(r.trackId), r]));
  return { items: ids.map((x) => byId.get(x)).filter((t): t is ItSong => !!t).map(trackItem), country: cc };
}

// ---------------------------------------------------------------------------
// İçe aktarma eşleştirmesi (Spotify / YouTube Music dosyaları). iTunes dakikada ~20 istek dediği için istekler
// aralıklı (en fazla ~4/sn; partiler küçük).

let nextSlot = 0;
async function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 250;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return fn();
}

export const cleanTitle = (s: string) =>
  s
    // "(Remastered 2011)", "- Live", "[feat. X]" gibi ekler aramayı bozuyor.
    .replace(/\s*[([][^)\]]*(remaster|live|feat\.?|ft\.|version|edit|mono|stereo|deluxe)[^)\]]*[)\]]/gi, "")
    .replace(/\s+-\s+.*(remaster|live|version|edit).*$/i, "")
    .replace(/"/g, "")
    .trim();

/** Sanatçısı uyan şarkılardan adı en yakın olan: "Creep" için "Creep (Acoustic)" önde gelse de asıl kayıt seçilir. */
export function pickTrack(results: ItSong[], title: string, artist: string): ItSong | null {
  const t = cleanTitle(title);
  let best: ItSong | null = null;
  let bestScore = 0;
  for (const s of results) {
    if (s.wrapperType !== "track" || nameMatchScore(s.artistName, artist) === 0) continue;
    const score = titleMatchScore([cleanTitle(s.trackName)], t);
    if (score > bestScore) [best, bestScore] = [s, score];
  }
  return best;
}

/** Sanatçı + şarkı adıyla tek şarkı bul; sanatçı uyuşmuyorsa null. */
export async function matchTrack(title: string, artist: string): Promise<CatalogItem | null> {
  const term = `${cleanTitle(artist)} ${cleanTitle(title)}`;
  // 25 sonuç: asıl kayıt ilk beşte olmayabiliyor (istek sayısı aynı).
  const { results } = await throttled(() => get<{ results: ItSong[] }>(searchUrl("song", term, 25)));
  const hit = pickTrack(results, title, artist);
  return hit ? trackItem(hit) : null;
}

export async function matchAlbum(title: string, artist: string): Promise<CatalogItem | null> {
  const t = cleanTitle(title);
  const { results } = await throttled(() => get<{ results: ItAlbum[] }>(searchUrl("album", `${cleanTitle(artist)} ${t}`, 5)));
  const albums = results.filter((r) => r.wrapperType === "collection");
  const hit =
    albums.find(
      (a) =>
        nameMatchScore(a.artistName, artist) > 0 && titleMatchScore([cleanTitle(albumTitle(a.collectionName).title)], t) > 0,
    ) ?? albums.find((a) => nameMatchScore(a.artistName, artist) > 0);
  return hit ? albumItem(hit) : null;
}

/** Sanatçıyı tam adıyla bul (takip etmek için). Fotoğraf sanatçı sayfası açılınca gelir. */
export async function matchArtist(name: string): Promise<{ id: string; name: string; photoUrl: string | null } | null> {
  const { results } = await throttled(() => get<{ results: ItArtist[] }>(searchUrl("musicArtist", name, 3)));
  const hit = results.find((a) => nameMatchScore(a.artistName, name) === 2);
  return hit ? { id: `am:${hit.artistId}`, name: hit.artistName, photoUrl: null } : null;
}
