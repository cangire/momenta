import { Platform } from "react-native";
import type { PurchasesPackage, PurchasesStoreProduct } from "react-native-purchases";

import { getPaymentsOpen } from "@/lib/payments";
import Purchases from "@/lib/store-sdk";
import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

/**
 * Mağaza içi abonelikler (RevenueCat). Anahtarlar EXPO_PUBLIC_REVENUECAT_IOS_KEY / _ANDROID_KEY ortam
 * değişkenlerinden gelir; yoksa satın alma "yakında" görünür. Expo Go'da kütüphane taklit (preview) modunda
 * çalışır: ekran açılır ama gerçek satın alma yalnızca geliştirici / mağaza derlemesinde olur.
 * Erişimin doğru kaynağı sunucudur (webhook → memberships); burası yalnızca satın almayı başlatır.
 */

export type Plan = "creator" | "supporter";

const API_KEY =
  Platform.OS === "ios"
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
    : Platform.OS === "android"
      ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
      : undefined;

export const purchasesAvailable = !!API_KEY;

let configuredFor: string | null = null;

/** RevenueCat'i bu kullanıcı için hazırla (kullanıcı kimliği = Supabase kimliği; webhook bununla eşleştirir). */
async function ensureConfigured(userId: string) {
  if (!API_KEY) throw new Error(t("purchases.notAvailable"));
  if (configuredFor === userId) return;
  if (configuredFor === null) {
    // RevenueCat yapılandırma sorunlarını (ör. teklifte ürün yok) "error" olarak yazıyor; geliştirmede bu tam ekran
    // hata açıyor. Uyarı olarak yaz: ekran fiyatsız açılır, sorun kayıtta görünür.
    Purchases.setLogHandler((level, message) => {
      if (level === Purchases.LOG_LEVEL.ERROR || level === Purchases.LOG_LEVEL.WARN)
        console.warn(`[RevenueCat] ${message}`);
    });
    Purchases.configure({ apiKey: API_KEY, appUserID: userId });
  } else {
    await Purchases.logIn(userId);
  }
  configuredFor = userId;
}

/** Her plan için aylık paket (RevenueCat'te "creator" ve "supporter" adlı teklifler). */
export async function getPlanPackages(userId: string): Promise<Partial<Record<Plan, PurchasesPackage>>> {
  await ensureConfigured(userId);
  const offerings = await Purchases.getOfferings();
  const pick = (id: Plan) => {
    const o = offerings.all[id];
    return o?.monthly ?? o?.availablePackages[0];
  };
  return { creator: pick("creator"), supporter: pick("supporter") };
}

const unitCount = (unit: string, count: number): string | null => {
  switch (unit) {
    case "DAY":
      return t("purchases.days", { count });
    case "WEEK":
      return t("purchases.weeks", { count });
    case "MONTH":
      return t("purchases.months", { count });
    case "YEAR":
      return t("purchases.years", { count });
    default:
      return null;
  }
};

/**
 * Ücretsiz deneme: ürünün tanıtım fiyatı 0 ise süresi ("1 hafta"). Deneme App Store Connect'te (ve RevenueCat Test
 * Store'da) ürüne "Free Trial" tanıtım teklifi olarak tanımlanır; burada yalnızca gösterilir.
 */
export function freeTrial(pkg: PurchasesPackage | undefined): string | null {
  const intro = pkg?.product.introPrice;
  if (!intro || intro.price !== 0) return null;
  const n = intro.periodNumberOfUnits * Math.max(1, intro.cycles);
  return unitCount(intro.periodUnit, n);
}

/**
 * Bu kişi denemeden yararlanabilir mi (daha önce aynı grupta deneme kullanmadıysa). iOS dışında ya da bilinmiyorsa
 * true (mağaza zaten uygun değilse denemeyi uygulamaz).
 */
export async function trialEligible(userId: string, productIds: string[]): Promise<Record<string, boolean>> {
  await ensureConfigured(userId);
  try {
    const r = await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
    return Object.fromEntries(
      productIds.map((id) => [
        id,
        r[id]?.status !== Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_INELIGIBLE,
      ]),
    );
  } catch {
    return Object.fromEntries(productIds.map((id) => [id, true]));
  }
}

/** Ekran açıkken satış kapatılmış olabilir: ödeme başlamadan hemen önce yeniden bak. */
async function ensureOpen() {
  if ((await getPaymentsOpen()) !== true) throw new Error(t("membership.closed"));
}

/** Satın al; kullanıcı vazgeçerse false döner. */
export async function buy(userId: string, pkg: PurchasesPackage): Promise<boolean> {
  await ensureOpen();
  await ensureConfigured(userId);
  try {
    await Purchases.purchasePackage(pkg);
    return true;
  } catch (e) {
    if ((e as { userCancelled?: boolean | null }).userCancelled) return false;
    throw e;
  }
}

export async function restore(userId: string) {
  await ensureConfigured(userId);
  await Purchases.restorePurchases();
}

export interface MembershipStatus {
  creatorUntil: string | null;
  supporterUntil: string | null;
  /** Üretici ücreti açık mı? Kapalıyken herkes paylaşabilir. */
  paywallOn: boolean;
}

/** Satın alınan ve yönetici hediyesi sürelerinden geç olanı. */
const later = (a: unknown, b: unknown): string | null => {
  const xs = [a, b].filter((x): x is string => typeof x === "string");
  return xs.length ? xs.reduce((p, c) => (Date.parse(c) > Date.parse(p) ? c : p)) : null;
};

/** Sunucudaki üyelik durumu (webhook birkaç saniye içinde günceller). */
export async function getMembershipStatus(userId: string): Promise<MembershipStatus> {
  const [{ data: m }, { data: cfg }] = await Promise.all([
    // "*": yönetici hediyesi sütunları (…_comp_until) eski sunucuda yoksa da sorgu bozulmasın.
    supabase.from("memberships").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("app_config").select("value").eq("key", "creator_paywall").maybeSingle(),
  ]);
  return {
    creatorUntil: later(m?.creator_until, m?.creator_comp_until),
    supporterUntil: later(m?.supporter_until, m?.supporter_comp_until),
    paywallOn: cfg?.value === true,
  };
}

export const isActive = (until: string | null) => !!until && Date.parse(until) > Date.now();

// ---------------------------------------------------------------------------
// Öne çıkarma (tek seferlik): App Store'da / RevenueCat'te "consumable" ürünler.

export type PromoDays = 7 | 14 | 30;
export const promoProductId = (days: PromoDays) => `momenta_promo_${days}d`;

/** Öne çıkarma ürünleri (fiyat mağazadan, yerel para biriminde). Tanımlı değilse boş. */
export async function getPromoProducts(userId: string): Promise<Partial<Record<PromoDays, PurchasesStoreProduct>>> {
  await ensureConfigured(userId);
  const ids = ([7, 14, 30] as const).map(promoProductId);
  const products = await Purchases.getProducts(ids, Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
  const out: Partial<Record<PromoDays, PurchasesStoreProduct>> = {};
  for (const p of products) {
    const m = /_(7|14|30)d$/.exec(p.identifier);
    if (m) out[Number(m[1]) as PromoDays] = p;
  }
  return out;
}

/** Öne çıkarmayı satın al; vazgeçilirse false. Yayına alma sunucuda (webhook) olur. */
export async function buyPromo(userId: string, product: PurchasesStoreProduct): Promise<boolean> {
  await ensureOpen();
  await ensureConfigured(userId);
  try {
    await Purchases.purchaseStoreProduct(product);
    return true;
  } catch (e) {
    if ((e as { userCancelled?: boolean | null }).userCancelled) return false;
    throw e;
  }
}
