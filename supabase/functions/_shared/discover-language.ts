// Keşifte dil süzgeci: makalede yazı dili (OpenAlex `language`, ISO 639-1), kitapta baskı dilleri (Open Library
// `languages`, MARC kodları: "tur", "eng"…). İstemci her zaman iki harfli kodla konuşur. Ayrı modül: test edilebilsin.

/** Open Library (MARC 21) dil kodu → ISO 639-1. */
const MARC_TO_ISO: Record<string, string> = {
  tur: "tr",
  eng: "en",
  ger: "de",
  spa: "es",
  fre: "fr",
  chi: "zh",
  por: "pt",
  rus: "ru",
  ita: "it",
  pol: "pl",
  dut: "nl",
  heb: "he",
  jpn: "ja",
  kor: "ko",
  ara: "ar",
  swe: "sv",
  gre: "el",
  cze: "cs",
  hun: "hu",
  dan: "da",
  nor: "no",
  fin: "fi",
  ukr: "uk",
  per: "fa",
  hin: "hi",
  cat: "ca",
  rum: "ro",
  bul: "bg",
  hrv: "hr",
  srp: "sr",
  ind: "id",
  vie: "vi",
  tha: "th",
};
const ISO_TO_MARC = Object.fromEntries(Object.entries(MARC_TO_ISO).map(([m, i]) => [i, m]));

export const marcToIso = (code: string): string | null => MARC_TO_ISO[code] ?? null;
export const isoToMarc = (code: string): string | null => ISO_TO_MARC[code] ?? null;

/** Geçerli dil kodu (ISO 639-1, ör. "tr"); değilse null. */
export function parseLanguage(v: unknown): string | null {
  return typeof v === "string" && /^[a-z]{2}$/.test(v) ? v : null;
}

/**
 * Katalog satırlarından dil seçenekleri: en az `min` içeriği olan diller, çoktan aza; Türkçe ve İngilizce her zaman
 * öne (varsa). Seçili tür / alt türe göre süzülmüş satırlar verilir ki sonucu olmayan dil çıkmasın.
 */
export function languageOptions(
  rows: { language?: string | null; languages?: unknown }[],
  min = 3,
  limit = 14,
): string[] {
  const count = new Map<string, number>();
  for (const r of rows) {
    // Kitap: baskı dilleri (MARC) — her dil satır başına bir kez sayılır.
    const codes = Array.isArray(r.languages)
      ? new Set(r.languages.map((m) => (typeof m === "string" ? marcToIso(m) : null)))
      : new Set([r.language ?? null]);
    for (const c of codes) {
      const l = parseLanguage(c);
      if (l) count.set(l, (count.get(l) ?? 0) + 1);
    }
  }
  const rank = (l: string) => (l === "tr" ? 0 : l === "en" ? 1 : 2);
  return [...count.entries()]
    .filter(([, n]) => n >= min)
    .sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1])
    .slice(0, limit)
    .map(([l]) => l);
}
