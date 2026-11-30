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
export async function discover(
  q: DiscoverQuery,
): Promise<{
  results: SearchResult[];
  genreOptions: string[];
  hasMore: boolean;
}> {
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
