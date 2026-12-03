// Deezer API istemcisi: albüm, şarkı ve sanatçı araması, albüm/şarkı detayı ve sanatçı diskografisi.
// Anahtar gerektirmez; Türkiye'de de kullanılabiliyor ve tür adlarını Türkçe veriyor.

import { nameMatchScore, normalize, titleMatchScore } from "./text.ts";
import type { CatalogItem } from "./tmdb.ts";
import { providerAlert } from "./provider-alert.ts";

const BASE = "https://api.deezer.com";
const TIMEOUT_MS = 5000;

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { "Accept-Language": "tr" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("deezer", res);
  if (!res.ok) throw new Error(`Deezer hatası: ${res.status}`);
  const d = (await res.json()) as T & { error?: { message: string } };
  if (d.error) throw new Error(`Deezer: ${d.error.message}`);
  return d;
}

interface DzArtist {
  id: number;
  name: string;
  picture_xl?: string;
  picture_big?: string;
  nb_fan?: number;
  nb_album?: number;
}
interface DzAlbum {
  id: number;
  title: string;
  cover_xl?: string;
  cover_big?: string;
  release_date?: string;
  nb_tracks?: number;
  record_type?: string; // album | single | ep | compile
  artist?: DzArtist;
  fans?: number;
}
interface DzTrack {
  id: number;
  title: string;
  duration: number;
  rank?: number;
  preview?: string;
  track_position?: number;
  release_date?: string;
  artist: DzArtist;
  album: DzAlbum;
}

const yearOf = (d?: string) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);

export function albumItem(a: DzAlbum, artist?: DzArtist): CatalogItem {
  const ar = a.artist ?? artist;
  return {
    external_id: `album:${a.id}`,
    type: "music",
    title: a.title,
    original_title: ar?.name ?? null, // ikinci satırda sanatçı
    year: yearOf(a.release_date),
    poster_url: a.cover_xl ?? a.cover_big ?? null,
    genres: [a.record_type === "single" ? "Single" : a.record_type === "ep" ? "EP" : "Albüm"],
    metadata: {
      deezer_id: a.id,
      music_kind: "album",
      artist_id: ar?.id ?? null,
      artists: ar ? [ar.name] : [],
      vote_count: a.fans ?? 0,
    },
  };
}

export function trackItem(t: DzTrack): CatalogItem {
  return {
    external_id: `track:${t.id}`,
    type: "music",
    title: t.title,
    original_title: t.artist.name,
    year: yearOf(t.release_date ?? t.album.release_date),
    poster_url: t.album.cover_xl ?? t.album.cover_big ?? null,
    genres: ["Şarkı"],
    metadata: {
      deezer_id: t.id,
      music_kind: "track",
      artist_id: t.artist.id,
      artists: [t.artist.name],
      album_title: t.album.title,
      preview_url: t.preview || null,
      duration_sec: t.duration,
      // Deezer "rank" popülerlik puanı (~10⁵–10⁶); diğer türlerin oy sayısıyla aynı ölçeğe çek.
      vote_count: Math.round((t.rank ?? 0) / 100),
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

/** Albüm ve şarkı araması (her birinden en fazla 4). Ne başlığı ne sanatçısı eşleşenler elenir. */
export async function searchDeezer(query: string): Promise<MusicSearchItem[]> {
  const [albums, tracks] = await Promise.all([
    get<{ data: DzAlbum[] }>("/search/album", { q: query, limit: "10" }),
    get<{ data: DzTrack[] }>("/search/track", { q: query, limit: "15" }),
  ]);
  const albumResults = albums.data
    .map((a, i) => {
      const match = titleScore(a.title, query) + (a.artist ? nameMatchScore(a.artist.name, query) : 0);
      // Arama sonucunda albüm popülerliği yok: eşleşme + Deezer sırası; tam albümler single'lardan önde.
      return { item: albumItem(a), match, score: match + 1.5 + (a.record_type === "album" ? 0.5 : 0) - i * 0.2 };
    })
    .filter((r) => r.match > 0)
    .slice(0, 4);

  // Aynı şarkının farklı yüklemeleri ("Şımarık" / "Simarik"): en popülerini tut.
  const seen = new Set<string>();
  const trackResults = tracks.data
    .map((t) => {
      const match = titleScore(t.title, query) + nameMatchScore(t.artist.name, query);
      return { item: trackItem(t), match, score: match + 0.6 * Math.log10((t.rank ?? 0) / 1000 + 1) };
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

export async function searchDeezerArtists(query: string): Promise<ArtistResult[]> {
  const { data } = await get<{ data: DzArtist[] }>("/search/artist", { q: query, limit: "4" });
  return (
    data
      // Tribute/cover hesaplarını ele: tam ad eşleşmesinde az, kısmi eşleşmede çok hayran şartı.
      .filter((a) => {
        const m = nameMatchScore(a.name, query);
        const fans = a.nb_fan ?? 0;
        return (m === 2 && fans >= 5000) || (m === 1 && fans >= 100000);
      })
      .slice(0, 2)
      .map((a) => ({
        id: `dz:${a.id}`,
        name: a.name,
        role: "Sanatçı",
        photoUrl: a.picture_xl ?? a.picture_big ?? null,
        knownFor: a.nb_fan ? `${a.nb_fan.toLocaleString("tr-TR")} hayran` : null,
        score: nameMatchScore(a.name, query) + Math.log10((a.nb_fan ?? 0) / 1000 + 1),
      }))
  );
}

export interface MusicDetail {
  overview: string | null;
  genres: string[];
  year: number | null;
  posterUrl: string | null;
  durationSec: number | null;
  previewUrl: string | null;
  tracks: { id: number; position: number; title: string; durationSec: number; previewUrl: string | null }[];
  artist: { id: number; name: string } | null;
  links: { provider: string; url: string }[];
}

/** Dinleme platformlarında arama linkleri + Deezer'daki sayfa. */
function listenLinks(title: string, artist: string | null, deezerUrl: string) {
  const q = encodeURIComponent([artist, title].filter(Boolean).join(" "));
  return [
    { provider: "Spotify", url: `https://open.spotify.com/search/${q}` },
    { provider: "Apple Music", url: `https://music.apple.com/tr/search?term=${q}` },
    { provider: "YouTube Music", url: `https://music.youtube.com/search?q=${q}` },
    { provider: "Deezer", url: deezerUrl },
  ];
}

export async function getDeezerDetail(kind: "album" | "track", id: number): Promise<MusicDetail> {
  if (kind === "album") {
    const a = await get<
      DzAlbum & {
        label?: string;
        duration?: number;
        genres?: { data: { name: string }[] };
        tracks: { data: DzTrack[] };
        link: string;
      }
    >(`/album/${id}`);
    const genres = (a.genres?.data ?? []).map((g) => g.name);
    return {
      overview:
        [a.label ? `Plak şirketi: ${a.label}` : null, a.nb_tracks ? `${a.nb_tracks} şarkı` : null]
          .filter(Boolean)
          .join(" · ") || null,
      genres: genres.length ? genres : ["Albüm"],
      year: yearOf(a.release_date),
      posterUrl: a.cover_xl ?? a.cover_big ?? null,
      durationSec: a.duration ?? null,
      previewUrl: null,
      tracks: a.tracks.data.map((t, i) => ({
        id: t.id,
        position: i + 1,
        title: t.title,
        durationSec: t.duration,
        previewUrl: t.preview || null,
      })),
      artist: a.artist ? { id: a.artist.id, name: a.artist.name } : null,
      links: listenLinks(a.title, a.artist?.name ?? null, a.link),
    };
  }
  const t = await get<DzTrack & { link: string; bpm?: number }>(`/track/${id}`);
  return {
    overview: `“${t.album.title}” albümünden${t.bpm ? ` · ${Math.round(t.bpm)} BPM` : ""}`,
    genres: ["Şarkı"],
    year: yearOf(t.release_date ?? t.album.release_date),
    posterUrl: t.album.cover_xl ?? t.album.cover_big ?? null,
    durationSec: t.duration,
    previewUrl: t.preview || null,
    tracks: [],
    artist: { id: t.artist.id, name: t.artist.name },
    links: listenLinks(t.title, t.artist.name, t.link),
  };
}

export interface ArtistDetail {
  name: string;
  photoUrl: string | null;
  fans: number;
  topTracks: CatalogItem[];
  albums: CatalogItem[];
}

export async function getDeezerArtist(id: number): Promise<ArtistDetail> {
  const [artist, top, albums] = await Promise.all([
    get<DzArtist>(`/artist/${id}`),
    get<{ data: DzTrack[] }>(`/artist/${id}/top`, { limit: "10" }),
    get<{ data: DzAlbum[] }>(`/artist/${id}/albums`, { limit: "100" }),
  ]);
  return {
    name: artist.name,
    photoUrl: artist.picture_xl ?? artist.picture_big ?? null,
    fans: artist.nb_fan ?? 0,
    topTracks: top.data.map(trackItem),
    // En yeni önce; albümler single'lardan önce.
    albums: albums.data
      .sort(
        (a, b) =>
          Number(b.record_type === "album") - Number(a.record_type === "album") ||
          (b.release_date ?? "").localeCompare(a.release_date ?? ""),
      )
      .map((a) => albumItem(a, artist)),
  };
}

/** Deezer'ın resmî "Top Turkey" listesi: Türkiye'de bu hafta en çok dinlenen şarkılar. */
/** Deezer Charts'ın ülke listeleri; listede olmayan bölgeler için dünya listesi. */
const TOP_PLAYLISTS: Record<string, number> = {
  TR: 1116189071,
  US: 1313621735,
  GB: 1111142221,
  FR: 1109890291,
  DE: 1111143121,
  ES: 1116190041,
  IT: 1116187241,
  BR: 1111141961,
  MX: 1111142361,
  NL: 1266971851,
  CA: 1652248171,
  AU: 1313616925,
  JP: 1362508955,
};
const TOP_WORLDWIDE = 3155776842;

/** Bölgede (ülkede) bu hafta en çok dinlenenler; bölge listesi yoksa dünya listesi. */
export async function deezerTopChart(region: string): Promise<CatalogItem[]> {
  const id = TOP_PLAYLISTS[region] ?? TOP_WORLDWIDE;
  const { data } = await get<{ data: DzTrack[] }>(`/playlist/${id}/tracks`, { limit: "20" });
  return data.map(trackItem);
}

export const deezerHasChart = (region: string) => region in TOP_PLAYLISTS;

export async function deezerTopTurkey(): Promise<CatalogItem[]> {
  return deezerTopChart("TR");
}

// ---------------------------------------------------------------------------
// İçe aktarma eşleştirmesi (Spotify / YouTube Music dosyaları).
// Deezer'ın sınırı 5 sn'de 50 istek: istekleri ~110 ms aralıkla sıraya koy.

let nextSlot = 0;
async function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 110;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return fn();
}

const clean = (s: string) =>
  s
    // "(Remastered 2011)", "- Live", "[feat. X]" gibi ekler aramayı bozuyor.
    .replace(/\s*[([][^)\]]*(remaster|live|feat\.?|ft\.|version|edit|mono|stereo|deluxe)[^)\]]*[)\]]/gi, "")
    .replace(/\s+-\s+.*(remaster|live|version|edit).*$/i, "")
    .replace(/"/g, "")
    .trim();

/** Sanatçı + şarkı adıyla tek şarkı bul; sanatçı uyuşmuyorsa null. */
export async function matchTrack(title: string, artist: string): Promise<CatalogItem | null> {
  const strict = await throttled(() =>
    get<{ data: DzTrack[] }>("/search/track", { q: `artist:"${clean(artist)}" track:"${clean(title)}"`, limit: "3" }),
  );
  let hit = strict.data.find((t) => nameMatchScore(t.artist.name, artist) > 0) ?? strict.data[0];
  if (!hit) {
    const loose = await throttled(() =>
      get<{ data: DzTrack[] }>("/search/track", { q: `${clean(artist)} ${clean(title)}`, limit: "3" }),
    );
    hit = loose.data.find(
      (t) => nameMatchScore(t.artist.name, artist) > 0 && titleMatchScore([t.title], clean(title)) > 0,
    );
  }
  return hit ? trackItem(hit) : null;
}

export async function matchAlbum(title: string, artist: string): Promise<CatalogItem | null> {
  const res = await throttled(() =>
    get<{ data: DzAlbum[] }>("/search/album", { q: `artist:"${clean(artist)}" album:"${clean(title)}"`, limit: "3" }),
  );
  const hit =
    res.data.find(
      (a) => a.artist && nameMatchScore(a.artist.name, artist) > 0 && titleMatchScore([a.title], clean(title)) > 0,
    ) ?? res.data.find((a) => a.artist && nameMatchScore(a.artist.name, artist) > 0);
  return hit ? albumItem(hit) : null;
}

/** Sanatçıyı tam adıyla bul (takip etmek için). */
export async function matchArtist(name: string): Promise<{ id: string; name: string; photoUrl: string | null } | null> {
  const res = await throttled(() => get<{ data: DzArtist[] }>("/search/artist", { q: name, limit: "3" }));
  const hit = res.data.find((a) => nameMatchScore(a.name, name) === 2);
  return hit ? { id: `dz:${hit.id}`, name: hit.name, photoUrl: hit.picture_xl ?? hit.picture_big ?? null } : null;
}

/** Benzer sanatçıların en popüler şarkıları (öneri motoru için). */
export async function deezerRelated(artistId: number): Promise<CatalogItem[]> {
  const { data } = await get<{ data: DzArtist[] }>(`/artist/${artistId}/related`, { limit: "5" });
  const tops = await Promise.all(
    data.slice(0, 5).map((a) =>
      get<{ data: DzTrack[] }>(`/artist/${a.id}/top`, { limit: "1" })
        .then((r) => r.data[0])
        .catch(() => undefined),
    ),
  );
  return tops.filter((t): t is DzTrack => !!t).map(trackItem);
}
