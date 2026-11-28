import { Platform } from "react-native";

import { cleanVoice, decodeWav, encodeWav } from "@/lib/voice-dsp";

/**
 * Kaydı paylaşmadan önce temizle (uğultu / hışırtı süzgeci, gürültü kapısı, seviye). iPhone'da kayıt sıkıştırılmamış
 * WAV alınır; temizlenmiş kopya önbelleğe yazılır ve onun adresi döner. Başka biçimde ya da hata olursa kayıt olduğu
 * gibi kalır.
 */
export async function cleanRecording(uri: string): Promise<string> {
  if (Platform.OS !== "ios" || !uri.toLowerCase().split("?")[0].endsWith(".wav")) return uri;
  try {
    const { File, Paths } = await import("expo-file-system");
    const pcm = decodeWav(await new File(uri).bytes());
    if (!pcm) return uri;
    const out = new File(Paths.cache, `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`);
    out.create();
    out.write(encodeWav(cleanVoice(pcm)));
    return out.uri;
  } catch {
    return uri;
  }
}
