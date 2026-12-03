import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/**
 * Ekran yönü (expo-screen-orientation) güvenli sarmalayıcı: modül yalnızca uygulama derlemesinde varsa yüklenir.
 * Eski bir derlemede (modül yokken) doğrudan içe aktarmak bütün uygulamayı çökertiyordu; burada sessizce atlanır.
 */
const available = Platform.OS !== "web" && !!requireOptionalNativeModule("ExpoScreenOrientation");

// Çağrılar sırayla çalışır: art arda gelen "kilitle / serbest bırak" isteklerinde en son istenen kazansın
// (aksi halde yarışta dikey akışta ekran serbest kalabiliyordu).
let queue: Promise<void> = Promise.resolve();
let wanted: "portrait" | "free" = "portrait";

function apply(next: "portrait" | "free") {
  wanted = next;
  if (!available) return Promise.resolve();
  queue = queue.then(async () => {
    if (wanted !== next) return; // bu arada başka bir istek geldi
    try {
      const SO = await import("expo-screen-orientation");
      if (next === "portrait") await SO.lockAsync(SO.OrientationLock.PORTRAIT_UP);
      else await SO.unlockAsync();
    } catch (e) {
      // Uygulamayı bozmaz; geliştirme sırasında görünsün.
      console.warn("Ekran yönü ayarlanamadı:", next, e);
    }
  });
  return queue;
}

export function lockPortrait() {
  return apply("portrait");
}

export function unlockOrientation() {
  return apply("free");
}
