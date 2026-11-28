import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

// expo-haptics yalnızca yeni derlemelerde var: yoksa (eski derleme, web) sessizce hiçbir şey yapma.
const available = Platform.OS !== "web" && !!requireOptionalNativeModule("ExpoHaptics");

/** Hafif dokunuş: beğeni, listeye ekleme, seçim. */
export function tap() {
  if (!available) return;
  import("expo-haptics").then((H) => H.impactAsync(H.ImpactFeedbackStyle.Light)).catch(() => {});
}

/** Başarı: paylaşıldı, gönderildi. */
export function success() {
  if (!available) return;
  import("expo-haptics").then((H) => H.notificationAsync(H.NotificationFeedbackType.Success)).catch(() => {});
}
