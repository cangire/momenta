import type { ChatGif } from "@momenta/shared";
import { Image } from "expo-image";
import { StyleSheet } from "react-native";

/** Sohbette KLIPY GIF'i / çıkartması: Klipy adresinden olduğu gibi gösterilir. Çıkartma zeminsiz, daha küçük. */
export function ChatGifView({ gif }: { gif: ChatGif }) {
  const sticker = gif.kind === "sticker";
  return (
    <Image
      source={gif.url}
      style={[
        sticker ? styles.sticker : styles.gif,
        { aspectRatio: Math.min(3, Math.max(0.4, gif.width / Math.max(1, gif.height))) },
      ]}
      contentFit="contain"
      autoplay
      accessibilityLabel={sticker ? "sticker" : "GIF"}
    />
  );
}

const styles = StyleSheet.create({
  gif: { width: 220, borderRadius: 10 },
  sticker: { width: 140 },
});
