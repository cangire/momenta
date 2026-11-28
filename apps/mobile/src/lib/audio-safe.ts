import type { AudioPlayer } from "expo-audio";

/**
 * Oynatıcıyı güvenle durdur: kaynağı henüz yüklenmemiş, boş ya da bileşeni kaldırılmış (serbest bırakılmış)
 * oynatıcıda `pause()` hata fırlatır ("pause function failed"); bu durumlarda sessizce geç.
 */
export function safePause(p: AudioPlayer | null | undefined) {
  try {
    p?.pause();
  } catch {
    // yok say
  }
}
