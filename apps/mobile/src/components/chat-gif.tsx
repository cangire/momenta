import type { ChatGif } from "@momenta/shared";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { themeMode } from "@/lib/theme";

const WATERMARK = require("../../assets/klipy/watermark.png");
const POWERED_BY =
  themeMode === "day" ? require("../../assets/klipy/powered-by-day.png") : require("../../assets/klipy/powered-by.png");

/** Klipy'nin önerdiği filigran: gönderilen GIF / çıkartmanın sol alt köşesinde yarı saydam "KLIPY" (görsele basılmaz). */
export function KlipyWatermark({ size = 34 }: { size?: number }) {
  return (
    <Image
      source={WATERMARK}
      style={[styles.watermark, { width: size, height: size * (103 / 376) }]}
      contentFit="contain"
      pointerEvents="none"
      accessibilityLabel="KLIPY"
    />
  );
}

/** Seçicide arama kutusunun yanında "Powered by KLIPY" logosu (Klipy marka dosyası; koyu ve açık zemin için iki sürüm). */
export function PoweredByKlipy({ height = 17 }: { height?: number }) {
  return (
    <Image
      source={POWERED_BY}
      style={{ height, width: height * (640 / 137) }}
      contentFit="contain"
      accessibilityLabel="Powered by KLIPY"
    />
  );
}

/** Sohbette ve yorumlarda KLIPY GIF'i / çıkartması: Klipy adresinden olduğu gibi gösterilir. Çıkartma zeminsiz, daha küçük. */
export function ChatGifView({ gif }: { gif: ChatGif }) {
  const sticker = gif.kind === "sticker";
  return (
    <View
      style={[
        sticker ? styles.sticker : styles.gif,
        { aspectRatio: Math.min(3, Math.max(0.4, gif.width / Math.max(1, gif.height))) },
      ]}
    >
      <Image
        source={gif.url}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        autoplay
        accessibilityLabel={sticker ? "sticker" : "GIF"}
      />
      <KlipyWatermark size={sticker ? 28 : 34} />
    </View>
  );
}

const styles = StyleSheet.create({
  gif: { width: 220, borderRadius: 10, overflow: "hidden" },
  sticker: { width: 140 },
  watermark: { position: "absolute", left: 6, bottom: 5, opacity: 0.75 },
});
