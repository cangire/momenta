// TMDB istemcisi — yalnızca Edge Function'larda çalışır, token telefona gitmez.

const TMDB_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w342";
const ANIMATION_GENRE = 16;

// TMDB tür kimliklerinin Türkçe karşılıkları (film + dizi).
const GENRES_TR: Record<number, string> = {
  28: "Aksiyon", 12: "Macera", 16: "Animasyon", 35: "Komedi", 80: "Suç",
  99: "Belgesel", 18: "Dram", 10751: "Aile", 14: "Fantastik", 36: "Tarih",
  27: "Korku", 10402: "Müzik", 9648: "Gizem", 10749: "Romantik",
  878: "Bilim Kurgu", 10770: "TV Filmi", 53: "Gerilim", 10752: "Savaş",
  37: "Western", 10759: "Aksiyon & Macera", 10762: "Çocuk", 10763: "Haber",
  10764: "Reality", 10765: "Bilim Kurgu & Fantastik", 10766: "Pembe Dizi",
  10767: "Talk Show", 10768: "Savaş & Politik",
};

interface TmdbResult {
  id: number;
  media_type: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
  overview?: string;
  popularity?: number;
}

export interface CatalogItem {
  external_id: string;
  type: "movie" | "tv" | "anime";
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
  genres: string[];
  metadata: Record<string, unknown>;
}

/** Japon yapımı animasyonları "anime" olarak sınıflandırır. */
function isAnime(r: TmdbResult): boolean {
  const genres = r.genre_ids ?? [];
  const japanese = r.original_language === "ja" || (r.origin_country ?? []).includes("JP");
  return genres.includes(ANIMATION_GENRE) && japanese;
}

function toCatalogItem(r: TmdbResult): CatalogItem {
  const date = r.release_date || r.first_air_date || "";
  const genreIds = r.genre_ids ?? [];
  return {
    external_id: `${r.media_type}:${r.id}`,
    type: isAnime(r) ? "anime" : (r.media_type as "movie" | "tv"),
    title: r.title ?? r.name ?? "",
    original_title: r.original_title ?? r.original_name ?? null,
    year: date ? Number(date.slice(0, 4)) : null,
    poster_url: r.poster_path ? `${IMAGE_BASE}${r.poster_path}` : null,
    genres: genreIds.map((id) => GENRES_TR[id]).filter(Boolean),
    metadata: {
      tmdb_id: r.id,
      tmdb_type: r.media_type,
      overview: r.overview ?? null,
      popularity: r.popularity ?? null,
    },
  };
}

export async function searchTmdb(query: string): Promise<CatalogItem[]> {
  const token = Deno.env.get("TMDB_API_READ_TOKEN");
  if (!token) throw new Error("TMDB_API_READ_TOKEN tanımlı değil");

  const url = new URL(`${TMDB_BASE}/search/multi`);
  url.searchParams.set("query", query);
  url.searchParams.set("language", "tr-TR");
  url.searchParams.set("include_adult", "false");
  url.searchParams.set("page", "1");

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`TMDB hatası: ${res.status}`);
  const data = (await res.json()) as { results: TmdbResult[] };

  return data.results
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map(toCatalogItem);
}
