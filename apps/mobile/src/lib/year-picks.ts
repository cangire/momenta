import type { LibraryItem, MediaType } from "@momenta/shared";

/**
 * Yıl özetinin "neler" kısmı: sayıların arkasındaki içerikler. Sayılar sunucudan (`my_year_summary`), buradakiler o yıl
 * bitirilenlerin listesinden seçilir. Yılın ve ayların sınırı sunucudaki gibi UTC.
 */
export interface YearPicks {
  /** Türe göre yılın seçimi; puan verilmemişse `rated` false ve en son bitirilen. */
  byType: { type: MediaType; item: LibraryItem; rated: boolean }[];
  /** 12 ay; o ayın en yüksek puanlısı, puan yoksa en son bitirileni. */
  months: (LibraryItem | null)[];
  /** En eski yapım (en az 20 yıllık). */
  oldest: LibraryItem | null;
  /** En çok oynanan oyun (toplam süre, en az 10 saat). */
  mostPlayed: LibraryItem | null;
  /** En düşük puan verilen (5 ve altı). */
  letdown: LibraryItem | null;
}

const OLD_YEARS = 20;
const MIN_PLAYTIME = 600;
const LOW_RATING = 5;

/** Puanı yüksek olan, eşitse daha yeni bitirilen önce. */
const better = (a: LibraryItem, b: LibraryItem) =>
  (b.rating ?? 0) - (a.rating ?? 0) || b.updatedAt.localeCompare(a.updatedAt);

export function yearPicks(items: LibraryItem[], year: number): YearPicks {
  const sorted = [...items].sort(better);
  const byType: YearPicks["byType"] = [];
  const months: YearPicks["months"] = new Array(12).fill(null);
  for (const item of sorted) {
    if (!byType.some((b) => b.type === item.media.type))
      byType.push({ type: item.media.type, item, rated: item.rating !== null });
    months[new Date(item.updatedAt).getUTCMonth()] ??= item;
  }
  // Çok bitirdiğin tür üstte.
  const count = (type: MediaType) => items.filter((i) => i.media.type === type).length;
  byType.sort((a, b) => count(b.type) - count(a.type));

  const old = items.filter((i) => i.media.year && i.media.year <= year - OLD_YEARS);
  const played = items.filter((i) => i.media.type === "game" && (i.playtimeMinutes ?? 0) >= MIN_PLAYTIME);
  const low = items.filter((i) => i.rating !== null && i.rating <= LOW_RATING);
  return {
    byType,
    months,
    oldest: old.sort((a, b) => a.media.year! - b.media.year!)[0] ?? null,
    mostPlayed: played.sort((a, b) => b.playtimeMinutes! - a.playtimeMinutes!)[0] ?? null,
    letdown: low.sort((a, b) => a.rating! - b.rating!)[0] ?? null,
  };
}
