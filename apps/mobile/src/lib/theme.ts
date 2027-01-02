import * as SecureStore from "expo-secure-store";
import { Appearance, DevSettings, Platform } from "react-native";

/**
 * Gece / gündüz görünümü. Renkler stil dosyaları yüklenirken okunur (`constants/colors.ts`), bu yüzden görünüm
 * açılışta bir kez belirlenir: seçim eşzamanlı okunur, "system" cihazın görünümüne uyar. Ayarlar'dan değişince
 * uygulama yeniden yüklenir; cihazın görünümü değişince bir sonraki açılışta uyulur (açık ekranı ve yazılanı bozmasın).
 */
export type ThemeMode = "night" | "day";
export type ThemePref = ThemeMode | "system";

const KEY = "momenta.theme";

export function resolveMode(pref: ThemePref, system: string | null | undefined): ThemeMode {
  if (pref !== "system") return pref;
  return system === "light" ? "day" : "night";
}

function readPref(): ThemePref {
  try {
    const v = Platform.OS === "web" ? window.localStorage.getItem(KEY) : SecureStore.getItem(KEY);
    return v === "night" || v === "day" ? v : "system";
  } catch {
    // Depo okunamadı (ör. cihaz kilitliyken): cihazın görünümü.
    return "system";
  }
}

const pref = readPref();
export const themeMode: ThemeMode = resolveMode(pref, Appearance.getColorScheme());

export function getThemePref(): ThemePref {
  return pref;
}

/** Klavye, durum çubuğu, sistem pencereleri ve webde kaydırma çubukları da uygulamayla aynı görünümde olsun. */
export function applySystemTheme(background: string) {
  if (Platform.OS !== "web") {
    Appearance.setColorScheme(themeMode === "day" ? "light" : "dark");
    return;
  }
  if (typeof document === "undefined") return;
  document.documentElement.style.colorScheme = themeMode === "day" ? "light" : "dark";
  document.body.style.backgroundColor = background;
}

async function reloadApp() {
  if (Platform.OS === "web") return window.location.reload();
  if (__DEV__) return DevSettings.reload();
  const Updates = await import("expo-updates");
  await Updates.reloadAsync();
}

/** Seçimi saklar ve uygulamayı yeni renklerle yeniden yükler. */
export async function setThemePref(next: ThemePref): Promise<void> {
  if (next === pref) return;
  if (Platform.OS === "web") window.localStorage.setItem(KEY, next);
  else {
    SecureStore.setItem(KEY, next);
    // Bizim verdiğimiz görünüm yeniden yüklemede kalmasın; "system" cihazınkini okuyabilsin.
    Appearance.setColorScheme("unspecified");
    await new Promise((r) => setTimeout(r, 150));
  }
  await reloadApp();
}
