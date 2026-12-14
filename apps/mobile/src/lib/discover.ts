import type { MediaType, SearchResult } from "@momenta/shared";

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
}

// Katalogda puanı tutulmayan türler (2026-12-14 ölçümü: bu türlerde puan %0). Bu türlerde puan filtresi ve
// sıralaması gösterilmez, gönderilmez; yoksa sonuç boş döner. Podcast yılı artık RSS'ten (başlangıç yılı) geliyor.
const NO_RATING = new Set<MediaType>(["article", "podcast", "music", "comic", "audiobook", "youtube"]);
const NO_YEAR = new Set<MediaType>([]);

export const discoverSupports = (type: MediaType) => ({ rating: !NO_RATING.has(type), year: !NO_YEAR.has(type) });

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
  hasMore: boolean;
}> {
  const q = normalizeDiscover(query);
  const { data, error } = await supabase.functions.invoke<{
    results: SearchResult[];
    genreOptions: string[];
    hasMore: boolean;
  }>("discover", {
    body: {
      type: q.type,
      genres: q.genres,
      minRating: q.minRating,
      sort: q.sort,
      page: q.page,
      ...yearBounds(q.years),
    },
  });
  if (error || !data) throw error ?? new Error("discover_failed");
  return data;
}
