// Öneri listelerinde aynı seriden çok fazla öğe olmasın diye kaba seri anahtarı.

/**
 * Seri anahtarı: başlığın alt başlıktan (":" / " - " / " – ") ve sondaki sayı / "Part" / "Movie" eklerinden önceki
 * kısmı. "The Hunger Games: Catching Fire" ve "The Hunger Games: Mockingjay - Part 2" → "the hunger games".
 */
export function seriesKey(type: string, title: string): string {
  const base = title
    .split(/\s*[:：]\s*|\s+[-–—]\s+/)[0]
    .toLocaleLowerCase("tr")
    .replace(/\b(part|movie|film|season|sezon|vol(ume)?|chapter)\b.*$/u, "")
    .replace(/\b(\d+|[ivx]+)\s*$/u, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return `${type}|${base || title.toLocaleLowerCase("tr")}`;
}
