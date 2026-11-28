import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/**
 * Ekran yönü (expo-screen-orientation) güvenli sarmalayıcı: modül yalnızca uygulama derlemesinde varsa yüklenir.
 * Eski bir derlemede (modül yokken) doğrudan içe aktarmak bütün uygulamayı çökertiyordu; burada sessizce atlanır.
 */
const available = Platform.OS !== "web" && !!requireOptionalNativeModule("ExpoScreenOrientation");

export async function lockPortrait() {
  if (!available) return;
  try {
    const SO = await import("expo-screen-orientation");
    await SO.lockAsync(SO.OrientationLock.PORTRAIT_UP);
  } catch {
    // yoksay
  }
}

export async function unlockOrientation() {
  if (!available) return;
  try {
    const SO = await import("expo-screen-orientation");
    await SO.unlockAsync();
  } catch {
    // yoksay
  }
}
