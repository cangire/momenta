import * as Sentry from "@sentry/react-native";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/**
 * Hata takibi (Sentry, proje: momenta-ll/momenta-mobile): çökmeler, yakalanmamış hatalar, performans izleri ve
 * loglar. Anahtar EXPO_PUBLIC_SENTRY_DSN'den (yerelde .env, derlemelerde eas.json); yoksa hiçbir şey gönderilmez.
 * Geliştirmede "development" ortamıyla ve tüm izlerle gönderilir; yayında izlerin %10'u.
 * Kişisel veri gönderilmez (sendDefaultPii kapalı): yalnızca kullanıcı kimliği ve hata ayrıntıları.
 * Ekran kaydı (Session Replay) kapalı: yalnızca hatada gönderilse bile sürekli ekran görüntüsü alıyordu ve ana iş
 * parçacığını 2 saniye dondurdu (MOMENTA-MOBILE-1Z).
 */
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const sentryEnabled = !!DSN;

// Sentry'nin expo-updates entegrasyonları paketi görünce yerel modülü ister; uzaktan güncelleme eklenmeden önce
// alınmış build'lerde (geliştirme build'i, eski TestFlight) modül yok ve uygulama açılışta hata veriyordu.
const hasUpdatesModule = Platform.OS !== "web" && !!requireOptionalNativeModule("ExpoUpdates");
const UPDATES_INTEGRATIONS = new Set(["ExpoUpdatesListener", "ExpoConstants"]);

export function initSentry() {
  if (!sentryEnabled) return;
  Sentry.init({
    dsn: DSN,
    sendDefaultPii: false,
    environment: __DEV__ ? "development" : (process.env.EXPO_PUBLIC_APP_VARIANT ?? "production"),
    tracesSampleRate: __DEV__ ? 1.0 : 0.1,
    profilesSampleRate: __DEV__ ? 1.0 : 0.1,
    enableLogs: true,
    integrations: (defaults) => defaults.filter((i) => hasUpdatesModule || !UPDATES_INTEGRATIONS.has(i.name)),
  });
}

/** Oturum açan kişiyi hatalara bağla (yalnızca kimlik). */
export function setSentryUser(userId: string | null) {
  if (!sentryEnabled) return;
  Sentry.setUser(userId ? { id: userId } : null);
}

export { Sentry };
