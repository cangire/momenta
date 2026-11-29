import { Platform } from "react-native";
import Purchases, { type PurchasesPackage } from "react-native-purchases";

import { supabase } from "@/lib/supabase";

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
  if (!API_KEY) throw new Error("Satın alma henüz açık değil.");
  if (configuredFor === userId) return;
  if (configuredFor === null) {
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

const UNIT_TR: Record<string, string> = { DAY: "gün", WEEK: "hafta", MONTH: "ay", YEAR: "yıl" };

/**
 * Ücretsiz deneme: ürünün tanıtım fiyatı 0 ise süresi ("1 hafta"). Deneme App Store Connect'te (ve RevenueCat Test
 * Store'da) ürüne "Free Trial" tanıtım teklifi olarak tanımlanır; burada yalnızca gösterilir.
 */
export function freeTrial(pkg: PurchasesPackage | undefined): string | null {
  const intro = pkg?.product.introPrice;
  if (!intro || intro.price !== 0) return null;
  const n = intro.periodNumberOfUnits * Math.max(1, intro.cycles);
  const unit = UNIT_TR[intro.periodUnit] ?? "";
  return unit ? `${n} ${unit}` : null;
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

/** Satın al; kullanıcı vazgeçerse false döner. */
export async function buy(userId: string, pkg: PurchasesPackage): Promise<boolean> {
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

/** Sunucudaki üyelik durumu (webhook birkaç saniye içinde günceller). */
export async function getMembershipStatus(userId: string): Promise<MembershipStatus> {
  const [{ data: m }, { data: cfg }] = await Promise.all([
    supabase.from("memberships").select("creator_until, supporter_until").eq("user_id", userId).maybeSingle(),
    supabase.from("app_config").select("value").eq("key", "creator_paywall").maybeSingle(),
  ]);
  return {
    creatorUntil: (m?.creator_until as string | null) ?? null,
    supporterUntil: (m?.supporter_until as string | null) ?? null,
    paywallOn: cfg?.value === true,
  };
}

export const isActive = (until: string | null) => !!until && Date.parse(until) > Date.now();
