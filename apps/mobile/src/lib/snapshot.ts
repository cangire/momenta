import type { ComponentRef } from "react";
import { NativeModules, Platform, TurboModuleRegistry, type View } from "react-native";

export type ViewHandle = ComponentRef<typeof View>;

/**
 * Bir görünümün resmini çeker (meme editöründe katmanlar görsele basılır). Ekran görüntüsü modülü yalnızca
 * yeni derlemelerde var: eskisinde (ve web'de) `available` false, doğrudan import etmek uygulamayı çökertmesin.
 */
export const snapshotAvailable =
  Platform.OS !== "web" && !!(TurboModuleRegistry.get("RNViewShot") ?? NativeModules.RNViewShot);

export async function captureView(view: ViewHandle): Promise<string> {
  if (!snapshotAvailable) throw new Error("snapshot-unavailable");
  const { captureRef } = await import("react-native-view-shot");
  return captureRef(view as unknown as Parameters<typeof captureRef>[0], {
    format: "jpg",
    quality: 0.9,
    result: "tmpfile",
  });
}
