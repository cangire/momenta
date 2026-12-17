// Keşifte dil süzgeci (şimdilik makaleler: OpenAlex `language`). Ayrı modül: test edilebilsin.

/** Geçerli dil kodu (ISO 639-1, ör. "tr"); değilse null. */
export function parseLanguage(v: unknown): string | null {
  return typeof v === "string" && /^[a-z]{2}$/.test(v) ? v : null;
}

/**
 * Katalog satırlarından dil seçenekleri: en az `min` içeriği olan diller, çoktan aza; Türkçe ve İngilizce her zaman
 * öne (varsa). Seçili tür / alt türe göre süzülmüş satırlar verilir ki sonucu olmayan dil çıkmasın.
 */
export function languageOptions(rows: { language: string | null }[], min = 3): string[] {
  const count = new Map<string, number>();
  for (const r of rows) {
    const l = parseLanguage(r.language);
    if (l) count.set(l, (count.get(l) ?? 0) + 1);
  }
  const rank = (l: string) => (l === "tr" ? 0 : l === "en" ? 1 : 2);
  return [...count.entries()]
    .filter(([, n]) => n >= min)
    .sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1])
    .map(([l]) => l);
}
