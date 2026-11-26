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
  vote_average?: number;
  vote_count?: number;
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
      vote_average: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
      vote_count: r.vote_count ?? 0,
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
    .map((r, index) => ({ item: toCatalogItem(r), score: relevance(r, query, index) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}

const normalize = (s: string) =>
  s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N} ]/gu, "").trim();

/**
 * TMDB'nin sırası çoğu zaman karışık geliyor (az bilinen yapımlar üstte).
 * Basit alaka puanı: başlık eşleşmesi + oy sayısı (ne kadar bilindiği) + TMDB'nin kendi sırası.
 */
function relevance(r: TmdbResult, query: string, index: number): number {
  const q = normalize(query);
  const titles = [r.title, r.name, r.original_title, r.original_name].filter(Boolean).map((t) => normalize(t!));
  let score = 0;
  if (titles.some((t) => t === q)) score += 2;
  else if (titles.some((t) => t.startsWith(q))) score += 1.5;
  else if (titles.some((t) => t.includes(q))) score += 0.5;
  // Oy sayısı logaritmik: 10 oy ≈ 1, 1.000 oy ≈ 3, 30.000 oy ≈ 4.5
  score += Math.log10((r.vote_count ?? 0) + 1);
  score -= index * 0.05;
  return score;
}

// ---------------------------------------------------------------------------
// Detay + "nerede izlenir"

const LOGO_BASE = "https://image.tmdb.org/t/p/w92";
const BACKDROP_BASE = "https://image.tmdb.org/t/p/w780";
const PROFILE_BASE = "https://image.tmdb.org/t/p/w185";

interface TmdbProvider {
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}

interface TmdbDetail {
  title?: string;
  name?: string;
  overview?: string;
  tagline?: string;
  backdrop_path?: string | null;
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  vote_average?: number;
  genres?: { id: number; name: string }[];
  credits?: { cast?: { name: string; character?: string; profile_path?: string | null }[] };
  "watch/providers"?: {
    results: Record<
      string,
      {
        link?: string;
        flatrate?: TmdbProvider[];
        free?: TmdbProvider[];
        ads?: TmdbProvider[];
        rent?: TmdbProvider[];
        buy?: TmdbProvider[];
      }
    >;
  };
}

export interface TmdbDetailResult {
  overview: string | null;
  tagline: string | null;
  backdrop_url: string | null;
  runtime_minutes: number | null;
  seasons: number | null;
  episodes: number | null;
  vote_average: number | null;
  genres: string[];
  cast: { name: string; character: string | null; photoUrl: string | null }[];
  watch_link: string | null;
  providers: {
    provider: string;
    kind: "stream" | "free" | "rent" | "buy";
    logo_url: string | null;
    display_priority: number;
  }[];
}

async function tmdbGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const token = Deno.env.get("TMDB_API_READ_TOKEN");
  if (!token) throw new Error("TMDB_API_READ_TOKEN tanımlı değil");
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`TMDB hatası: ${res.status}`);
  return (await res.json()) as T;
}

export async function getTmdbDetail(
  type: "movie" | "tv",
  id: number,
  country = "TR",
): Promise<TmdbDetailResult> {
  const d = await tmdbGet<TmdbDetail>(`/${type}/${id}`, {
    language: "tr-TR",
    append_to_response: "watch/providers,credits",
  });

  // Türkçe özet yoksa İngilizcesini kullan.
  let overview = d.overview?.trim() || null;
  if (!overview) {
    const en = await tmdbGet<TmdbDetail>(`/${type}/${id}`, { language: "en-US" });
    overview = en.overview?.trim() || null;
  }

  const region = d["watch/providers"]?.results?.[country];
  const providers: TmdbDetailResult["providers"] = [];
  const add = (list: TmdbProvider[] | undefined, kind: TmdbDetailResult["providers"][number]["kind"]) => {
    for (const p of list ?? []) {
      // Aynı platform hem "free" hem "ads" altında gelebilir — tekrarı engelle.
      if (providers.some((x) => x.provider === p.provider_name && x.kind === kind)) continue;
      providers.push({
        provider: p.provider_name,
        kind,
        logo_url: p.logo_path ? `${LOGO_BASE}${p.logo_path}` : null,
        display_priority: p.display_priority,
      });
    }
  };
  add(region?.flatrate, "stream");
  add(region?.free, "free");
  add(region?.ads, "free");
  add(region?.rent, "rent");
  add(region?.buy, "buy");

  return {
    overview,
    tagline: d.tagline?.trim() || null,
    backdrop_url: d.backdrop_path ? `${BACKDROP_BASE}${d.backdrop_path}` : null,
    runtime_minutes: d.runtime ?? d.episode_run_time?.[0] ?? null,
    seasons: d.number_of_seasons ?? null,
    episodes: d.number_of_episodes ?? null,
    vote_average: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
    genres: (d.genres ?? []).map((g) => g.name),
    cast: (d.credits?.cast ?? []).slice(0, 10).map((c) => ({
      name: c.name,
      character: c.character || null,
      photoUrl: c.profile_path ? `${PROFILE_BASE}${c.profile_path}` : null,
    })),
    watch_link: region?.link ?? null,
    providers,
  };
}
