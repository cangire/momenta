import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";

export type AgeBand = "13+" | "under13";
export type AgeSource = "apple" | "google" | "self";

/** Momenta'nın yaş sınırı (kullanım koşulları: 13 yaşından küçükler kullanamaz). */
export const MIN_AGE = 13;

/**
 * Sistem yaş sinyali kullanılabilir mi? iOS 26+ (Declared Age Range) ve Android (Play Age Signals).
 * Yerel modül bu build'de yoksa (eski geliştirme sürümü) ya da iOS 26 öncesinde false: o zaman doğum yılı sorulur.
 * Not: iOS 26 öncesinde modül "yetişkin" (lowerBound 18) döndürür; bu yüzden sürüm burada ayrıca kontrol edilir.
 */
export function systemAgeAvailable(): boolean {
  if (Platform.OS === "web") return false;
  if (!requireOptionalNativeModule("ExpoAgeRange")) return false;
  if (Platform.OS === "ios") return Number.parseInt(String(Platform.Version), 10) >= 26;
  return Platform.OS === "android";
}

/**
 * Sistemden yaş aralığını ister (kullanıcıya "yaş aralığını paylaş" penceresi açılır).
 * Döner: bant ve kaynak; kullanıcı paylaşmazsa ya da sinyal yoksa null (doğum yılına düşülür).
 */
export async function requestSystemAge(): Promise<{ band: AgeBand; source: AgeSource } | null> {
  if (!systemAgeAvailable()) return null;
  // Yerel modül yalnızca burada yüklenir: eski build'lerde dosyanın içe aktarılması çökmesin.
  const AgeRange = await import("expo-age-range");
  try {
    if (Platform.OS === "android") {
      const status = await AgeRange.requestAgeSignalsAccessAsync();
      if (status !== "SHARED") return null;
    }
    const res = await AgeRange.requestAgeRangeAsync({ threshold1: MIN_AGE });
    const source: AgeSource = Platform.OS === "ios" ? "apple" : "google";
    if (res.lowerBound != null && res.lowerBound >= MIN_AGE) return { band: "13+", source };
    if (res.upperBound != null && res.upperBound < MIN_AGE) return { band: "under13", source };
    return null;
  } catch {
    // Paylaşmayı reddetti, hesap yok, desteklenmiyor: doğum yılı sorulur.
    return null;
  }
}

/** Beyan edilen doğum yılından bant. Yıl farkı tam 13 ise (doğum günü bilinmez) 13+ sayılır. */
export function bandFromBirthYear(year: number, now = new Date()): AgeBand {
  return now.getFullYear() - year >= MIN_AGE ? "13+" : "under13";
}

/** Yazılan doğum yılını doğrular: 4 haneli, 1900 ile bu yıl arasında. Geçersizse null. */
export function parseBirthYear(input: string, now = new Date()): number | null {
  if (!/^\d{4}$/.test(input.trim())) return null;
  const y = Number.parseInt(input, 10);
  return y >= 1900 && y <= now.getFullYear() ? y : null;
}

/** Sunucuya kaydeder; 13 yaş altı kaydı istemciden geri alınamaz (dönen değer geçerli bant). */
export async function saveAgeBand(band: AgeBand, source: AgeSource): Promise<AgeBand> {
  const { data, error } = await supabase.rpc("set_age_band", { p_band: band, p_source: source });
  if (error) throw error;
  return (data as AgeBand) ?? band;
}
