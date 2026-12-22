import { formatDate } from "@/lib/i18n";

/** Ay ızgarası yardımcıları: Takvim ve İstatistiklerim'deki "bitirdiklerin" takvimi aynı yapıyı kullanır. */

const pad = (n: number) => String(n).padStart(2, "0");
/** Yerel gün: YYYY-MM-DD (m: 0–11). */
export const isoDay = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

export function localDayOf(at: string | Date): string {
  const d = new Date(at);
  return isoDay(d.getFullYear(), d.getMonth(), d.getDate());
}

// 2024-01-01 pazartesi: haftanın günleri pazartesiden başlar.
export const weekdayNames = () =>
  Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 1 + i), { weekday: "short" }));
export const monthName = (m: number) => formatDate(new Date(2024, m, 1), { month: "long" });

/** Ayın günleri, pazartesiden başlayan haftalara bölünmüş (boş hücreler null). */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const first = (new Date(year, month, 1).getDay() + 6) % 7; // Pzt = 0
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
