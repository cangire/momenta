// İndirim bildirimi: bir indirim için bir kez, oyun başına değil kişi başına tek bildirim.

import { formatMoney } from "./text.ts";

/** Aynı oyun bu süre içinde yeniden indirime girerse yalnızca belirgin daha büyük indirimde haber verilir. */
export const QUIET_DAYS = 30;
/** Süren indirimde yeniden haber vermek için oran en az bu kadar puan büyümeli (%40 → %50). */
export const DEEPER_POINTS = 10;

export interface SaleState {
  discount_percent: number;
  /** Son bildirilen oran ve zamanı. */
  sale_cut: number | null;
  sale_notified_at: string | null;
}

/** Fiyata değil orana bakılır: TL karşılığı kurla her gün oynar, indirim oranı oynamaz. */
export function shouldNotifySale(before: SaleState | undefined, cut: number, now = Date.now()): boolean {
  if (!before || cut <= 0) return false; // ilk kayıt yalnızca saklanır
  const last = before.sale_notified_at ? Date.parse(before.sale_notified_at) : null;
  const quiet = last !== null && now - last < QUIET_DAYS * 86_400_000;
  if (before.discount_percent === 0 && !quiet) return true;
  return cut >= Math.max(before.sale_cut ?? 0, quiet ? 0 : before.discount_percent) + DEEPER_POINTS;
}

export interface Sale {
  mediaId: string;
  title: string;
  shop: string;
  cut: number;
  final: number;
  currency: string;
  allTimeLow: boolean;
}

/** Bir kişinin o günkü indirimleri: tek oyunsa oyunun kendisi, daha fazlaysa hepsi tek bildirimde. */
export function saleNotice(sales: Sale[], lang: string): { title: string; body: string; url: string } {
  const en = lang === "en";
  if (sales.length === 1) {
    const s = sales[0];
    const price = formatMoney(s.final, s.currency);
    return {
      title: s.title,
      body: en
        ? `${s.cut}% off at ${s.shop}: ${price}${s.allTimeLow ? " · lowest price we've seen" : ""}`
        : `${s.shop}'da %${s.cut} indirimde: ${price}${s.allTimeLow ? " · gördüğümüz en düşük fiyat" : ""}`,
      url: `/media/${s.mediaId}`,
    };
  }
  const top = [...sales].sort((a, b) => b.cut - a.cut).slice(0, 3);
  const names = top.map((s) => (en ? `${s.title} ${s.cut}%` : `${s.title} %${s.cut}`)).join(", ");
  const rest = sales.length - top.length;
  return {
    title: en ? `${sales.length} games on your wishlist are on sale` : `İstek listende ${sales.length} oyun indirimde`,
    body: rest > 0 ? (en ? `${names} and ${rest} more` : `${names} ve ${rest} oyun daha`) : names,
    // Ana sayfadaki "İstek listende indirimde" rafı.
    url: "/",
  };
}
