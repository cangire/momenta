import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/**
 * Video oynatma (expo-video) ve kare alma (expo-video-thumbnails) yalnızca yeni derlemelerde var. Eski derlemede
 * doğrudan import etmek uygulamayı çökertir: önce bununla kontrol et, bileşenleri dinamik yükle.
 */
export const videoAvailable =
  Platform.OS !== "web" &&
  !!requireOptionalNativeModule("ExpoVideo") &&
  !!requireOptionalNativeModule("ExpoVideoThumbnails");

/** Videodan kapak ve denetim kareleri (yerel jpeg dosyaları). */
export async function videoStills(uri: string, durationMs: number): Promise<{ cover: string; frames: string[] }> {
  const { getThumbnailAsync } = await import("expo-video-thumbnails");
  const d = Math.max(500, durationMs);
  const times = [Math.min(400, d / 4), d / 3, (2 * d) / 3].map(Math.round);
  const shots = await Promise.all(times.map((time) => getThumbnailAsync(uri, { time, quality: 0.7 })));
  return { cover: shots[0].uri, frames: shots.map((s) => s.uri) };
}

/** Videoyu memes/<userId>/ altına yükler, herkese açık adresini döner. */
export async function uploadMemeVideo(userId: string, uri: string): Promise<string> {
  const { File } = await import("expo-file-system");
  const { supabase } = await import("@/lib/supabase");
  const ext = (uri.split("?")[0].split(".").pop() ?? "mp4").toLowerCase();
  const mov = ext === "mov" || ext === "qt";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-video.${mov ? "mov" : "mp4"}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("memes");
  const { error } = await bucket.upload(path, bytes, { contentType: mov ? "video/quicktime" : "video/mp4" });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}
