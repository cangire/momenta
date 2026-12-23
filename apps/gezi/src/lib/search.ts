import type { City } from "@/lib/types";

const FOLD: Record<string, string> = { ı: "i", ş: "s", ğ: "g", ü: "u", ö: "o", ç: "c", â: "a", î: "i" };
/** Büyük / küçük harf ve Türkçe harf farkını yok sayar: "ISTANBUL", "istanbul", "İstanbul" aynıdır. */
export const fold = (s: string) =>
  s
    .replace(/[Iİ]/g, "i")
    .toLowerCase()
    .replace(/[ışğüöçâî]/g, (c) => FOLD[c])
    .trim();

export const cityMatches = (c: City, query: string) => {
  const q = fold(query);
  return !q || [c.name, c.country, ...c.places.map((p) => p.name)].some((s) => fold(s).includes(q));
};
