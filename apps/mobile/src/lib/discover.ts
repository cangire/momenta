import type { MediaType, SearchResult } from "@momenta/shared";

import AsyncStorage from "@react-native-async-storage/async-storage";

import type { YearRange } from "@/components/search-filters";
import { supabase } from "@/lib/supabase";

export type DiscoverSort = "popular" | "rating" | "newest";

export interface DiscoverQuery {
  type: MediaType;
  genres: string[];
  years: YearRange;
  minRating: number;
  sort: DiscoverSort;
  page: number;
  /** Yapım ülkesi (ISO, ör. "KR"); yalnızca film / dizi. */
  country?: string | null;
  /** Türkiye'de bu platformlardan birinde (TMDB sağlayıcı kimlikleri); yalnızca film / dizi. */
  providers?: number[];
  /** Makale dili (ISO 639-1, ör. "tr"). */
  language?: string | null;
}

export interface WatchProviderOption {
  id: number;
  name: string;
  logoUrl: string | null;
}

/** Ülke süzgecindeki ülkeler (ISO 3166-1); en çok aranan yapım ülkeleri. */
export const DISCOVER_COUNTRIES = ["TR", "KR", "US", "GB", "JP", "ES", "IN", "FR", "DE", "IT", "MX", "CN"] as const;
/** Anime / manga / novel (AniList): yalnızca Japonya, Kore (manhwa), Çin (manhua), Tayvan ayrılabiliyor. */
export const ANILIST_COUNTRIES = ["JP", "KR", "CN", "TW"] as const;

const ANILIST_TYPES = new Set<MediaType>(["anime", "manga", "novel"]);

/** Adı yerelleştirilmiş diller (makale dil süzgeci); listede olmayan kod büyük harfle gösterilir. */
export const DISCOVER_LANGUAGES = [
  "tr",
  "en",
  "es",
  "pt",
  "fr",
  "de",
  "it",
  "id",
  "ar",
  "ru",
  "ja",
  "ko",
  "zh",
  "nl",
  "pl",
  "hr",
  "fi",
  "ca",
  "he",
  "sv",
  "el",
  "cs",
  "hu",
  "da",
  "uk",
  "fa",
  "ro",
  "vi",
  "th",
] as const;
export type DiscoverLanguage = (typeof DISCOVER_LANGUAGES)[number];
export const isNamedLanguage = (code: string): code is DiscoverLanguage =>
  (DISCOVER_LANGUAGES as readonly string[]).includes(code);

export type DiscoverCountry = (typeof DISCOVER_COUNTRIES)[number] | (typeof ANILIST_COUNTRIES)[number];

/** Türün sunduğu ülkeler (sunucu hangilerinde sonuç olduğunu söylemezse hepsi). */
export const discoverCountries = (type: MediaType): readonly DiscoverCountry[] =>
  type === "movie" || type === "tv" ? DISCOVER_COUNTRIES : ANILIST_TYPES.has(type) ? ANILIST_COUNTRIES : [];

// Katalogda puanı tutulmayan türler (2026-12-14 ölçümü: bu türlerde puan %0). Bu türlerde puan filtresi ve
// sıralaması gösterilmez, gönderilmez; yoksa sonuç boş döner. Podcast yılı artık RSS'ten (başlangıç yılı) geliyor.
const NO_RATING = new Set<MediaType>(["article", "podcast", "music", "comic", "audiobook", "youtube"]);
const NO_YEAR = new Set<MediaType>([]);

export const discoverSupports = (type: MediaType) => ({
  rating: !NO_RATING.has(type),
  year: !NO_YEAR.has(type),
  // Ülke: TMDB (film / dizi) ve AniList (anime / manga / novel); platform yalnızca TMDB'de.
  country: type === "movie" || type === "tv" || ANILIST_TYPES.has(type),
  providers: type === "movie" || type === "tv",
  // Dil: makalede yazı dili (OpenAlex), kitapta baskı dilleri (Open Library).
  language: type === "article" || type === "book",
});

/** Türün desteklemediği filtre / sıralama varsayılana döner. */
export function normalizeDiscover<T extends Pick<DiscoverQuery, "type" | "years" | "minRating" | "sort">>(q: T): T {
  const sup = discoverSupports(q.type);
  const sort =
    (q.sort === "rating" && !sup.rating) || (q.sort === "newest" && !sup.year) ? ("popular" as const) : q.sort;
  return {
    ...q,
    years: sup.year ? q.years : "all",
    minRating: sup.rating ? q.minRating : 0,
    sort,
  };
}

/** Yıl aralığı çipi → sunucunun beklediği başlangıç / bitiş yılı. */
function yearBounds(y: YearRange): {
  yearFrom: number | null;
  yearTo: number | null;
} {
  if (y === "all") return { yearFrom: null, yearTo: null };
  if (y === "2020") return { yearFrom: 2020, yearTo: null };
  if (y === "older") return { yearFrom: null, yearTo: 1989 };
  const start = Number(y);
  return { yearFrom: start, yearTo: start + 9 };
}

/** Yazmadan keşif: TMDB / AniList / IGDB ya da kendi kataloğumuz (sunucu türe göre seçer). */
export async function discover(query: DiscoverQuery): Promise<{
  results: SearchResult[];
  genreOptions: string[];
  providerOptions: WatchProviderOption[];
  /**
   * Seçili tür / alt türde sonucu olan ülkeler. `undefined`: bu yanıtta yok (sonraki sayfalar);
   * `null`: alınamadı (hepsi gösterilir).
   */
  countryOptions?: string[] | null;
  /** Makalede sonucu olan diller (ilk sayfada); `null`: alınamadı. */
  languageOptions?: string[] | null;
  hasMore: boolean;
}> {
  const q = normalizeDiscover(query);
  const sup = discoverSupports(q.type);
  const { data, error } = await supabase.functions.invoke<{
    results: SearchResult[];
    genreOptions: string[];
    providerOptions?: WatchProviderOption[];
    countryOptions?: string[] | null;
    languageOptions?: string[] | null;
    hasMore: boolean;
  }>("discover", {
    body: {
      type: q.type,
      genres: q.genres,
      minRating: q.minRating,
      sort: q.sort,
      page: q.page,
      ...yearBounds(q.years),
      ...(sup.country && q.country && (discoverCountries(q.type) as readonly string[]).includes(q.country)
        ? { country: q.country }
        : {}),
      ...(sup.providers && q.providers?.length ? { providers: q.providers } : {}),
      ...(sup.language && q.language ? { language: q.language } : {}),
    },
  });
  if (error || !data) throw error ?? new Error("discover_failed");
  return { ...data, providerOptions: data.providerOptions ?? [] };
}

const PROVIDERS_KEY = "discover.providers";

/** Seçilen platformlar telefonda hatırlanır ("Netflix'im var": her keşifte seçili gelir). Sunucuya yazılmaz. */
export async function loadSavedProviders(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(PROVIDERS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is number => typeof x === "number").slice(0, 8) : [];
  } catch {
    return [];
  }
}

export async function saveProviders(ids: number[]) {
  await AsyncStorage.setItem(PROVIDERS_KEY, JSON.stringify(ids.slice(0, 8))).catch(() => {});
}

const TYPE_KEY = "discover.type";

/** En son bakılan tür: Keşfet bir dahaki açılışta onunla başlar. Geçersiz / gizli türse null. */
export async function loadSavedType(allowed: readonly MediaType[]): Promise<MediaType | null> {
  try {
    const raw = await AsyncStorage.getItem(TYPE_KEY);
    return raw && (allowed as readonly string[]).includes(raw) ? (raw as MediaType) : null;
  } catch {
    return null;
  }
}

export async function saveType(type: MediaType) {
  await AsyncStorage.setItem(TYPE_KEY, type).catch(() => {});
}
