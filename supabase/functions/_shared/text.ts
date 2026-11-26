/** Karşılaştırma için başlık normalleştirme: küçük harf, aksan/noktalama yok. */
export const normalize = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Başlık eşleşmesine göre alaka puanı (0 / 0.5 / 1.5 / 2). */
export function titleMatchScore(titles: (string | null | undefined)[], query: string): number {
  const q = normalize(query);
  const ts = titles.filter((t): t is string => !!t).map(normalize);
  if (ts.some((t) => t === q)) return 2;
  if (ts.some((t) => t.startsWith(q))) return 1.5;
  if (ts.some((t) => t.includes(q))) return 0.5;
  return 0;
}
