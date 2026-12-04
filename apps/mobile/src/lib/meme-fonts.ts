import { Anton_400Regular } from "@expo-google-fonts/anton/400Regular";
import { Bangers_400Regular } from "@expo-google-fonts/bangers/400Regular";
import { Caveat_700Bold } from "@expo-google-fonts/caveat/700Bold";
import { LuckiestGuy_400Regular } from "@expo-google-fonts/luckiest-guy/400Regular";
import { Pacifico_400Regular } from "@expo-google-fonts/pacifico/400Regular";
import { PressStart2P_400Regular } from "@expo-google-fonts/press-start-2p/400Regular";
import { loadAsync, useFonts } from "expo-font";

/**
 * Meme yazı tipleri (Google Fonts, OFL lisanslı; hepsinde Türkçe harfler var): uygulamayla birlikte gelir, açılışta arka planda yüklenir.
 * Yüklenene kadar yazı sistem yazı tipiyle görünür.
 */
export const MEME_FONTS = {
  Anton: Anton_400Regular,
  Bangers: Bangers_400Regular,
  Caveat: Caveat_700Bold,
  LuckiestGuy: LuckiestGuy_400Regular,
  Pacifico: Pacifico_400Regular,
  PressStart2P: PressStart2P_400Regular,
};
export type MemeFontName = keyof typeof MEME_FONTS;

/** Açılışta bir kez (beklemeden) yükler. */
export function preloadMemeFonts() {
  loadAsync(MEME_FONTS).catch(() => {});
}

/** Yazı tipleri yüklendi mi (yüklenince yeniden çizer). */
export function useMemeFonts() {
  const [loaded] = useFonts(MEME_FONTS);
  return loaded;
}
