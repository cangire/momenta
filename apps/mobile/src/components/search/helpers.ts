import { MEDIA_TYPES, type MediaType, type PersonSummary, type SearchResult } from "@momenta/shared";

import { dateLocale, t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";

export type PeopleKind = "people" | "authors" | "companies";
export type Filter = "all" | MediaType | PeopleKind;

// Kişi sonuçları üç ayrı çip: oyuncu / yönetmen / sanatçı, yazar / akademisyen, yapım şirketi / oyun stüdyosu.
// Kişi türü kimlik önekinden (rol metni isteğin diline göre değişir): ol = Open Library yazarı, oa = OpenAlex
// akademisyeni, tmdbco = yapım şirketi, igdb = oyun stüdyosu.
export const isAuthor = (p: PersonSummary) => p.id.startsWith("ol:") || p.id.startsWith("oa:");
export const isCompany = (p: PersonSummary) => p.id.startsWith("tmdbco:") || p.id.startsWith("igdb:");
export const peopleGroupDefs = (): {
  key: PeopleKind;
  label: string;
  match: (p: PersonSummary) => boolean;
}[] => [
  {
    key: "people",
    label: t("search.people"),
    match: (p) => !isAuthor(p) && !isCompany(p),
  },
  { key: "authors", label: t("search.authors"), match: isAuthor },
  { key: "companies", label: t("search.companies"), match: isCompany },
];
export const isPeopleKind = (f: Filter): f is PeopleKind => peopleGroupDefs().some((g) => g.key === f);
export type Sort = "relevance" | "rating" | "newest" | "citations";

export const sortLabels = (): Record<Sort, string> => ({
  relevance: t("search.sort.relevance"),
  rating: t("search.sort.rating"),
  newest: t("search.sort.newest"),
  citations: t("search.sort.citations"),
});

/** Sıralama seçenekleri: puanı / yılı olmayan türde (müzikte puan, podcastte yıl) o sıralama gösterilmez. */
export function sortOptions(results: SearchResult[]): Sort[] {
  return (Object.keys(sortLabels()) as Sort[]).filter(
    (s) =>
      s === "relevance" ||
      (s === "rating" && results.some((r) => (r.voteAverage ?? 0) > 0)) ||
      (s === "newest" && results.some((r) => r.year != null)) ||
      (s === "citations" && results.some((r) => (r.citations ?? 0) > 0)),
  );
}

/**
 * Ağırlıklı puan (IMDb Top 250'nin kullandığı Bayes formülü): az oy almış 10/10'lar
 * yüzlerce oy almış 8.5'lerin önüne geçmesin.
 */
export function weightedRating(r: SearchResult): number {
  const v = r.voteCount ?? 0;
  const R = r.voteAverage ?? 0;
  const m = 300; // güvenilir sayılması için gereken oy
  const C = 6.5; // ortalama puan
  return (v / (v + m)) * R + (m / (v + m)) * C;
}

export function sortResults(results: SearchResult[], sort: Sort): SearchResult[] {
  if (sort === "relevance") return results; // sunucu zaten alakaya göre sıralı döner
  const sorted = [...results];
  if (sort === "rating") sorted.sort((a, b) => weightedRating(b) - weightedRating(a));
  else if (sort === "citations") sorted.sort((a, b) => (b.citations ?? -1) - (a.citations ?? -1));
  else sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  return sorted;
}

/**
 * Sonuçları türlere ayırır. Bölüm sırası, bölümün en alakalı sonucunun sırasıdır
 * ("tarkan" → önce Müzik); eşitlikte MEDIA_TYPES sırası.
 */
// Yan türler (podcast, makale, müzik): adı birebir tutmadıkça film / dizi / oyunun önüne geçmesin
// ("nolan" → önce podcastler değil, Nolan'ın filmleri).
export const SIDE_TYPES = new Set<MediaType>(["podcast", "article", "music", "audiobook", "comic"]);

export function groupByType(results: SearchResult[], filter: Filter, query = "", personMatch = false) {
  const q = query.trim().toLocaleLowerCase(dateLocale());
  const firstIndex = (type: MediaType) => {
    const i = results.findIndex((r) => r.type === type);
    if (i === -1) return Infinity;
    const exact = results.some((r) => r.type === type && r.title.toLocaleLowerCase(dateLocale()) === q);
    // Aranan bir kişiyse (yönetmen, yazar…) yan türler her durumda sonda.
    return SIDE_TYPES.has(type) && (!exact || personMatch) ? i + 1000 : i;
  };
  return MEDIA_TYPES.filter((type) => filter === "all" || filter === type)
    .sort((a, b) => firstIndex(a) - firstIndex(b))
    .map((type) => ({
      type,
      title: mediaTypeLabels()[type],
      data: results.filter((r) => r.type === type),
    }))
    .filter((section) => section.data.length > 0);
}
