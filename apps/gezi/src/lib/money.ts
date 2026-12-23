import type { Currency } from "@/lib/types";

export interface Rates {
  /** Kurun ait olduğu gün, YYYY-AA-GG */
  date: string;
  /** 1 euro = kaç birim */
  perEuro: Record<Currency, number>;
}

/** Uygulamayla gelen kur: internet yokken ya da ilk açılışta kullanılır. Kaynak: Avrupa Merkez Bankası. */
export const BUNDLED_RATES: Rates = {
  date: "2026-12-23",
  perEuro: { EUR: 1, TRY: 54.9524, USD: 1.0678, GBP: 0.8367, CZK: 24.47, HUF: 366.83 },
};

export const CURRENCIES = Object.keys(BUNDLED_RATES.perEuro) as Currency[];
export const CURRENCY_SIGN: Record<Currency, string> = {
  TRY: "₺",
  EUR: "€",
  USD: "$",
  GBP: "£",
  CZK: "Kč",
  HUF: "Ft",
};

export const convert = (amount: number, from: Currency, to: Currency, r: Rates) =>
  from === to ? amount : (amount / r.perEuro[from]) * r.perEuro[to];

/** Binlik ayırıcılı tam sayı. Intl'e bağlı değil: bazı Android sürümlerinde Türkçe yerel ayar eksik. */
export function num(v: number): string {
  const n = Math.round(v);
  return (n < 0 ? "-" : "") + String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, ".");
}

/** `exact`: kuruş varsa gösterilir (kullanıcının ödediği tutar yuvarlanmaz). */
export function money(v: number, c: Currency, exact = false): string {
  const cents = Math.round(Math.abs(v) * 100) % 100;
  const s = exact && cents ? `${num(Math.trunc(v))},${String(cents).padStart(2, "0")}` : num(v);
  return c === "EUR" || c === "USD" || c === "GBP" ? CURRENCY_SIGN[c] + s : `${s} ${CURRENCY_SIGN[c]}`;
}

/** "1.250,50", "1250.5", "1 250" → sayı. Geçersiz, sıfır ya da aşırı büyükse null. */
export function parseAmount(text: string): number | null {
  let s = text.replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/\.(?=\d{3}(\.|$))/g, "");
  if (!/^\d+(\.\d*)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n < 1e9 ? n : null;
}

/** Avrupa Merkez Bankası'nın günlük XML'i. Beklenen kurlardan biri eksikse null (eski kur kalır). */
export function parseEcb(xml: string): Rates | null {
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  if (!date) return null;
  const perEuro = { EUR: 1 } as Record<Currency, number>;
  for (const c of CURRENCIES) {
    if (c === "EUR") continue;
    const v = Number(new RegExp(`currency=['"]${c}['"]\\s+rate=['"]([\\d.]+)['"]`).exec(xml)?.[1]);
    if (!(v > 0)) return null;
    perEuro[c] = v;
  }
  return { date, perEuro };
}
