import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType } from "@momenta/shared";
import { Image, type ImageProps } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { imageFailed, imageLoaded, imageLoadStarted } from "@/lib/image-perf";

const ICONS: Partial<Record<MediaType, keyof typeof Ionicons.glyphMap>> = {
  movie: "film",
  tv: "tv",
  anime: "sparkles",
  manga: "albums",
  novel: "library",
  game: "game-controller",
  book: "book",
  article: "document-text",
  music: "musical-notes",
  podcast: "mic",
  audiobook: "headset",
  comic: "flash",
  youtube: "logo-youtube",
};

const STEAM_POSTER = /\/apps\/(\d+)\/library_600x900(?:_2x)?\.jpg/;

/** Steam'in dikey kapağı her oyunda yok (eski oyunlar, çok oyunculu paketler); yatay başlık görseli neredeyse hep var. */
function steamHeader(url: string): string | null {
  const m = STEAM_POSTER.exec(url);
  return m ? url.replace(STEAM_POSTER, `/apps/${m[1]}/header.jpg`) : null;
}

/**
 * Open Library kapakları archive.org'dan geliyor ve zaman zaman 20-45 saniye sürüyor. Şartları kapağın kendi
 * adreslerinden gösterilmesini istiyor (docs/third-party-terms.md), bu yüzden kendi önbelleğimizden sunulmaz:
 * kapak gelene kadar altında tür simgesi ve başlık görünür.
 */
const SLOW_HOST = /^https:\/\/covers\.openlibrary\.org\//;

/**
 * Poster: görsel yüklenemezse siyah kutu kalmasın. Steam'de dikey kapak yoksa yatay başlık görseli ortalanır; o da
 * yoksa tür simgesi ve başlıkla sade bir kapak çizilir. `Image` ile aynı biçimde kullanılır.
 */
export function PosterImage({
  source,
  title,
  type,
  style,
  ...rest
}: Omit<ImageProps, "source"> & { source: string; title?: string; type?: MediaType }) {
  const [failed, setFailed] = useState<{ src: string; step: number } | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const step = failed?.src === source ? failed.step : 0;
  const header = steamHeader(source);

  const named = (
    <>
      <Ionicons name={(type && ICONS[type]) || "image-outline"} size={22} color={colors.textMuted} />
      {title ? (
        <Text style={styles.title} numberOfLines={3}>
          {title}
        </Text>
      ) : null}
    </>
  );

  if (step === 0) {
    const slow = SLOW_HOST.test(source);
    const image = (
      <Image
        recyclingKey={source}
        cachePolicy="memory-disk"
        {...rest}
        source={source}
        style={slow ? StyleSheet.absoluteFill : style}
        onLoadStart={() => {
          imageLoadStarted(source);
          rest.onLoadStart?.();
        }}
        onLoad={(e) => {
          imageLoaded(source, e.cacheType);
          if (slow) setLoaded(source);
          rest.onLoad?.(e);
        }}
        onError={(e) => {
          // Steam'de dikey kapağın olmaması beklenen bir durum (yaklaşık %7): yatay görsele geçilir, bildirilmez.
          // Yatay görsel de yüklenemezse bildirilir.
          if (!header) imageFailed(source);
          setFailed({ src: source, step: header ? 1 : 2 });
          rest.onError?.(e);
        }}
      />
    );
    if (!slow) return image;
    return (
      <View style={[style as object, styles.box, styles.center]}>
        {loaded === source ? null : named}
        {image}
      </View>
    );
  }
  if (step === 1 && header) {
    return (
      <View style={[style as object, styles.box]}>
        <Image
          source={header}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={24}
          onError={() => {
            imageFailed(header);
            setFailed({ src: source, step: 2 });
          }}
        />
        <View style={styles.shade} />
        <Image source={header} style={styles.header} contentFit="contain" />
      </View>
    );
  }
  return <View style={[style as object, styles.box, styles.center]}>{named}</View>;
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", backgroundColor: colors.surface, justifyContent: "center" },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.35)" },
  header: { width: "100%", aspectRatio: 460 / 215 },
  center: { alignItems: "center", gap: 6, padding: 6 },
  title: { color: colors.text, fontSize: 11, fontWeight: "700", textAlign: "center" },
});
