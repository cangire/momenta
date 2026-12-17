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
}

export interface WatchProviderOption {
  id: number;
  name: string;
  logoUrl: string | null;
}

/** Ülke süzgecindeki ülkeler (ISO 3166-1); en çok aranan yapım ülkeleri. */
export const DISCOVER_COUNTRIES = ["TR", "KR", "US", "GB", "JP", "ES", "IN", "FR", "DE", "IT", "MX", "CN"] as const;

// Katalogda puanı tutulmayan türler (2026-12-14 ölçümü: bu türlerde puan %0). Bu türlerde puan filtresi ve
// sıralaması gösterilmez, gönderilmez; yoksa sonuç boş döner. Podcast yılı artık RSS'ten (başlangıç yılı) geliyor.
const NO_RATING = new Set<MediaType>(["article", "podcast", "music", "comic", "audiobook", "youtube"]);
const NO_YEAR = new Set<MediaType>([]);

export const discoverSupports = (type: MediaType) => ({
  rating: !NO_RATING.has(type),
  year: !NO_YEAR.has(type),
  // Ülke ve platform yalnızca TMDB keşfinde (film / dizi) var.
  country: type === "movie" || type === "tv",
  providers: type === "movie" || type === "tv",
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
  hasMore: boolean;
}> {
  const q = normalizeDiscover(query);
  const sup = discoverSupports(q.type);
  const { data, error } = await supabase.functions.invoke<{
    results: SearchResult[];
    genreOptions: string[];
    providerOptions?: WatchProviderOption[];
    hasMore: boolean;
  }>("discover", {
    body: {
      type: q.type,
      genres: q.genres,
      minRating: q.minRating,
      sort: q.sort,
      page: q.page,
      ...yearBounds(q.years),
      ...(sup.country && q.country ? { country: q.country } : {}),
      ...(sup.providers && q.providers?.length ? { providers: q.providers } : {}),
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
