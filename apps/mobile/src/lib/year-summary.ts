import type { MediaType } from "@momenta/shared";

import { formatNumber, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Yıl özeti (`my_year_summary` RPC'si). Kural istatistiklerle aynı: o yıl "bitti" işaretlenenler, tekrarlar bir kez. */
export interface YearItem {
  id: string;
  type: MediaType;
  title: string;
  poster_url: string | null;
}
export interface YearSummary {
  year: number;
  total: number;
  /** Tahmini toplam süre (dakika). */
  minutes: number;
  avg_rating: number | null;
  by_type: { type: MediaType; count: number; minutes: number }[];
  top_genres: { genre: string; count: number }[];
  top_rated: (YearItem & { rating: number })[];
  /** Ocak–Aralık, ay başına bitirilen sayısı (12 değer). */
  months: number[];
  first: (YearItem & { at: string }) | null;
  last: (YearItem & { at: string }) | null;
  reviews: number;
  lists: number;
}

export async function getYearSummary(year: number): Promise<YearSummary> {
  const { data, error } = await supabase.rpc("my_year_summary", { p_year: year });
  if (error) throw error;
  return data as YearSummary;
}

/**
 * Özetin öne çıkarıldığı dönem: Aralık'ta o yılın, 1–15 Ocak'ta geçen yılın özeti. Başka zaman null (özet
 * İstatistiklerim'den yine açılır).
 */
export function seasonYear(now = new Date()): number | null {
  const m = now.getMonth();
  if (m === 11) return now.getFullYear();
  if (m === 0 && now.getDate() <= 15) return now.getFullYear() - 1;
  return null;
}

/** En yoğun ay (0–11); hiç yoksa null. */
export function busiestMonth(months: number[]): number | null {
  let best: number | null = null;
  months.forEach((n, i) => {
    if (n > 0 && (best === null || n > months[best])) best = i;
  });
  return best;
}

export const hoursOf = (minutes: number) => Math.round(minutes / 60);

/**
 * Özetin metni: görsel paylaşılamadığında (Android, web, eski derleme) dışarıya, ayrıca uygulama içinde akışa ve
 * sohbete. Paylaşan kendisi olduğundan birinci tekil ("film izledim"). Uygulama içinde site adresi yerine okuyana
 * kendi özetini nereden bulacağı yazılır.
 */
export function summaryText(s: YearSummary, genreName: (g: string) => string, opts: { inApp?: boolean } = {}): string {
  const lines = s.by_type.map((b) => `• ${b.count} ${t(`stats.shared.${b.type}`)}`);
  const h = hoursOf(s.minutes);
  if (h > 0) lines.push(`• ${t("yearSummary.hoursLine", { hours: formatNumber(h) })}`);
  const genres = s.top_genres.slice(0, 3).map((g) => genreName(g.genre));
  const top = s.top_rated[0];
  return [
    t("stats.shareTitle", { year: s.year }),
    "",
    ...lines,
    ...(genres.length ? ["", t("stats.shareGenres", { genres: genres.join(", ") })] : []),
    ...(top ? [t("yearSummary.shareTop", { title: top.title })] : []),
    "",
    opts.inApp ? t("yearSummary.inAppFooter") : t("yearSummary.shareFooter"),
  ].join("\n");
}
