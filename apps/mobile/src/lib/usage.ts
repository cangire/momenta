import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import { getLocale } from "@/lib/i18n";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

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
  await supabase.rpc("track_open", { p_platform: platform(), p_locale: getLocale() });
}

function platform() {
  return Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
}

/** Bekleyen olay sayıları; toplu olarak gönderilir. */
let pending: Record<string, number> = {};
let timer: ReturnType<typeof setTimeout> | null = null;
const FLUSH_MS = 30_000;

/**
 * Kişisel veri içermeyen özellik sayacı: `screen:search`, `action:menu.media` gibi. Bellekte toplanır, 30 saniyede
 * bir (ya da uygulama arka plana geçince) tek istekle gönderilir. Sunucuda yalnızca gün + olay + platform başına bir
 * sayı tutulur. Ad: küçük harf, rakam ve `_:./()[]-` (en fazla 80 karakter).
 */
export function trackEvent(name: string) {
  if (!isSupabaseConfigured) return;
  pending[name] = (pending[name] ?? 0) + 1;
  if (!timer) timer = setTimeout(() => void flushEvents(), FLUSH_MS);
}

export async function flushEvents() {
  if (timer) clearTimeout(timer);
  timer = null;
  const batch = pending;
  pending = {};
  if (Object.keys(batch).length === 0) return;
  const { error } = await supabase.rpc("track_events", { p_platform: platform(), p_events: batch });
  // Geç yüklenir: paylaşım / menü modülleri bu dosyayı içe aktarıyor, Sentry'yi onlara taşımayalım.
  if (error) void import("@/lib/report-error").then((m) => m.logError(error, "usage.flushEvents"));
}

/**
 * Expo Router bölümlerinden ekran adı: gruplar atılır, dinamik parçalar şablon olarak kalır
 * (`(app)/(tabs)/search` → `screen:search`, `(app)/media/[id]` → `screen:media/[id]`).
 */
export function screenEventName(segments: readonly string[]) {
  const path = segments.filter((s) => !(s.startsWith("(") && s.endsWith(")"))).join("/");
  return `screen:${(path || "index").toLowerCase()}`.slice(0, 80);
}

export type UsageEvent = { event: string; total: number; ios: number; android: number; web: number };

export async function getUsageEvents(days = 7): Promise<UsageEvent[]> {
  const { data, error } = await supabase.rpc("usage_events", { p_days: days });
  if (error) throw error;
  return (data ?? []) as UsageEvent[];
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
