import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import { getLocale } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

const KEY = "momenta.lastOpenDay";

/**
 * Kişisel veri içermeyen kullanım ölçümü: bu cihaz bugün ilk kez açıldıysa günlük sayaç bir artar. Kimlik, cihaz
 * numarası ya da IP saklanmaz; sunucuda yalnızca gün + platform + dil başına bir sayı tutulur.
 */
export async function trackDailyOpen() {
  const today = new Date().toISOString().slice(0, 10);
  const last = await AsyncStorage.getItem(KEY).catch(() => null);
  if (last === today) return;
  await AsyncStorage.setItem(KEY, today).catch(() => {});
  const platform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
  await supabase.rpc("track_open", { p_platform: platform, p_locale: getLocale() });
}

export type UsageDay = {
  day: string;
  opens: number;
  opens_ios: number;
  opens_android: number;
  opens_en: number;
  signups: number;
  library: number;
  reviews: number;
  memes: number;
  creations: number;
  lists: number;
  messages: number;
  follows: number;
  likes: number;
};

export async function getUsageStats(days = 14): Promise<UsageDay[]> {
  const { data, error } = await supabase.rpc("usage_stats", { p_days: days });
  if (error) throw error;
  return (data ?? []) as UsageDay[];
}
