import * as Sentry from "@sentry/react-native";

/**
 * Hata takibi (Sentry): yayındaki uygulamada çökmeler ve yakalanmamış hatalar raporlanır. Anahtar
 * EXPO_PUBLIC_SENTRY_DSN ortam değişkeninden gelir; yoksa ya da geliştirme modundaysa hiçbir şey gönderilmez.
 * Kişisel veri gönderilmez: yalnızca kullanıcı kimliği (e-posta / ad değil) ve hata ayrıntıları.
 */
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const sentryEnabled = !!DSN && !__DEV__;

export function initSentry() {
  if (!sentryEnabled) return;
  Sentry.init({
    dsn: DSN,
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    environment: process.env.EXPO_PUBLIC_APP_VARIANT ?? "production",
  });
}

/** Oturum açan kişiyi hatalara bağla (yalnızca kimlik). */
export function setSentryUser(userId: string | null) {
  if (!sentryEnabled) return;
  Sentry.setUser(userId ? { id: userId } : null);
}

export { Sentry };
