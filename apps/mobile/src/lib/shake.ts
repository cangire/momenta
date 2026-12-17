import { requireOptionalNativeModule } from "expo";
import { router } from "expo-router";
import { useEffect } from "react";
import { Alert, AppState, Platform } from "react-native";

import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { trackEvent } from "@/lib/usage";

/**
 * Sallayınca geri bildirim: telefon sallanınca "Geri bildirim göndermek ister misin?" sorulur, evet derse form "Hata"
 * türüyle açılır. İvme sensörü modülü yalnızca yeni derlemelerde var; eski derlemede ve web'de kapalı (modül içe
 * aktarılmaz, uygulama çökmez). iOS'ta ivme sensörü izin istemez.
 */
export const shakeAvailable = Platform.OS !== "web" && !!requireOptionalNativeModule("ExponentAccelerometer");

export interface Sample {
  x: number;
  y: number;
  z: number;
}

/** Eşik (g): yerçekimi 1 g; normal kullanım 1,5 g'nin altında kalır. */
export const SHAKE_THRESHOLD = 2.3;
/** Sallama sayılması için bu süre içinde eşiği aşan en az iki hareket. */
export const SHAKE_WINDOW_MS = 600;
/** Bir sallamadan sonra yeniden sorulmadan önce. */
export const SHAKE_COOLDOWN_MS = 15_000;

/** Saf algılayıcı (test edilebilir): her ölçümde çağrılır, sallama algılanınca true döner. */
export function createShakeDetector() {
  let peaks: number[] = [];
  let lastShake = -Infinity;
  return (s: Sample, now: number): boolean => {
    const g = Math.sqrt(s.x * s.x + s.y * s.y + s.z * s.z);
    if (now - lastShake < SHAKE_COOLDOWN_MS) return false;
    if (g < SHAKE_THRESHOLD) return false;
    peaks = [...peaks.filter((p) => now - p < SHAKE_WINDOW_MS), now];
    if (peaks.length < 2) return false;
    peaks = [];
    lastShake = now;
    return true;
  };
}

function askFeedback() {
  trackEvent("action:shake_feedback.prompt");
  Alert.alert(t("shake.title"), t("shake.body"), [
    { text: t("common.cancel"), style: "cancel" },
    {
      text: t("shake.open"),
      onPress: () => {
        trackEvent("action:shake_feedback.open");
        router.push({ pathname: "/feedback", params: { kind: "bug" } });
      },
    },
  ]);
}

/** Oturum açıkken ve uygulama öndeyken sallamayı dinler. */
export function useShakeToFeedback(enabled: boolean) {
  useEffect(() => {
    if (!shakeAvailable || !enabled) return;
    let sub: { remove: () => void } | null = null;
    let cancelled = false;
    const detect = createShakeDetector();

    const start = async () => {
      try {
        const { Accelerometer } = await import("expo-sensors");
        if (cancelled || sub) return;
        Accelerometer.setUpdateInterval(100);
        sub = Accelerometer.addListener((m) => {
          if (detect(m, Date.now())) askFeedback();
        });
      } catch (e) {
        logError(e, "shake.start");
      }
    };
    const stop = () => {
      sub?.remove();
      sub = null;
    };

    void start();
    // Arka planda sensörü kapat (pil).
    const app = AppState.addEventListener("change", (s) => (s === "active" ? void start() : stop()));
    return () => {
      cancelled = true;
      stop();
      app.remove();
    };
  }, [enabled]);
}
