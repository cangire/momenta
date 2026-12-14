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

/**
 * Başlık sorguyla yalnızca kesme işareti silinince eşleşiyor mu? TMDB "dune" aramasında "Anatomie d'une chute"
 * döndürüyor ("d'une" → "dune"). Gerçek bir eşleşme (titleMatchScore > 0) varsa false.
 */
export function apostropheOnlyMatch(titles: (string | null | undefined)[], query: string): boolean {
  const q = normalize(query).replace(/ /g, "");
  if (q.length < 3 || titleMatchScore(titles, query) > 0) return false;
  return titles.some((t) => !!t && /['’]/.test(t) && normalize(t.replace(/['’]/g, "")).split(" ").includes(q));
}

/**
 * Kişi adı eşleşmesi: sorgudaki her kelime addaki bir kelimenin başı olmalı.
 * "nolan" → Christopher Nolan ✓, Nolan North ✓;  "dune" → Kyra Dune ✓ ama Dune ile ilgili kitaplar değil.
 * Dönen değer: 0 (eşleşmiyor), 1 (tüm kelimeler var), 2 (ad tam olarak sorgu).
 */
export function nameMatchScore(name: string, query: string): number {
  const n = normalize(name);
  const q = normalize(query);
  if (!q) return 0;
  if (n === q) return 2;
  const words = n.split(" ");
  return q.split(" ").every((w) => words.some((x) => x.startsWith(w))) ? 1 : 0;
}

/** Sorgu kelimelerinin ne kadarı başlıkta geçiyor (0–1). Uzun, akademik aramalarda tam eşleşme yerine. */
export function wordOverlap(title: string, query: string): number {
  const t = new Set(normalize(title).split(" "));
  const q = normalize(query)
    .split(" ")
    .filter((w) => w.length > 1);
  if (q.length === 0) return 0;
  return q.filter((w) => t.has(w)).length / q.length;
}

/** Kuruş / sent → "1.141,22 ₺" ya da "$29.99" (packages/shared formatMoney ile aynı). */
export function formatMoney(cents: number, currency: string | null): string {
  const v = cents / 100;
  if (currency === "TRY")
    return `${v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
  if (currency === "USD") return `$${v.toFixed(2)}`;
  if (currency === "EUR") return `€${v.toFixed(2)}`;
  return `${v.toFixed(2)} ${currency ?? ""}`.trim();
}
