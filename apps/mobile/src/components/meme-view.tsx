import Ionicons from "@expo/vector-icons/Ionicons";
import type { MemeImage } from "@momenta/shared";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { FxAnim } from "@/components/fx-layer";
import { LayerBody } from "@/components/meme-canvas";
import { MemeVoice } from "@/components/meme-voice";
import type { TimedOverlay } from "@/components/timed-overlays";
import { colors } from "@/constants/colors";
import { dateLocale, t } from "@/lib/i18n";
import { getMemeAudio, getMemeFx, type MemeAudio } from "@/lib/meme-audio";
import { captionInk, DEFAULT_CAPTION, type CaptionStyle } from "@/lib/meme-fx";

/**
 * Meme: görsel + klasik üst / alt yazı (büyük harf, beyaz, koyu gölgeli). Yazı boyutu genişliğe göre ölçeklenir.
 * Spoiler işaretliyse önce bulanık gösterilir, dokununca açılır.
 */
export function MemeView({
  meme,
  spoiler = false,
  radius = 12,
  voice = "play",
  audio,
}: {
  meme: Pick<MemeImage, "imageUrl" | "aspect" | "topText" | "bottomText"> & { id?: string };
  spoiler?: boolean;
  radius?: number;
  /** Seslendirme: köşede çalma düğmesi, küçük kutucuklarda yalnızca işaret, ya da hiç. */
  voice?: "play" | "badge" | "none";
  /** Editör önizlemesi: henüz paylaşılmamış ses. */
  audio?: MemeAudio | null;
}) {
  const [width, setWidth] = useState(0);
  // Kesitte yazı videonun üstüne çizilmez (YouTube kuralı: oynatıcının önünde katman olmaz); kutunun üstünde durur.
  const [clipFor, setClipFor] = useState<{ id: string; style: CaptionStyle | null } | null>(null);
  useEffect(() => {
    if (!meme.id || !meme.topText) return;
    let cancelled = false;
    const id = meme.id;
    getMemeAudio(id).then((a) => !cancelled && a?.clip && setClipFor({ id, style: a.captionStyle ?? null }));
    return () => {
      cancelled = true;
    };
  }, [meme.id, meme.topText]);
  const isClip = !!meme.id && clipFor?.id === meme.id;
  // Animasyonlu katmanlar (yapay zekâ / editör): görsele basılmaz, üstünde döngüde oynar.
  const [fx, setFx] = useState<{ id: string; layers: TimedOverlay[] } | null>(null);
  useEffect(() => {
    if (!meme.id) return;
    let cancelled = false;
    const id = meme.id;
    getMemeFx(id).then((layers) => !cancelled && layers && setFx({ id, layers }));
    return () => {
      cancelled = true;
    };
  }, [meme.id]);
  const fxLayers = fx && fx.id === meme.id ? fx.layers : null;
  const [revealed, setRevealed] = useState(false);
  const hidden = spoiler && !revealed;
  const fontSize = Math.max(14, Math.min(44, width * 0.085));
  const textStyle = [styles.text, { fontSize, lineHeight: fontSize * 1.1 }];

  // Kesit yazısı: videoya yapışık beyaz meme şeridi (oynatıcının dışında; üstüne katman konmaz).
  const banded = isClip && !!meme.topText;
  const box = (
    <View
      style={[styles.box, { aspectRatio: meme.aspect, borderRadius: banded ? 0 : radius }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <Image
        source={meme.imageUrl}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        blurRadius={hidden ? 40 : 0}
        transition={150}
      />
      {hidden ? (
        <Pressable style={styles.spoiler} onPress={() => setRevealed(true)}>
          <Ionicons name="eye-off-outline" size={22} color={colors.text} />
          <Text style={styles.spoilerText}>{t("memeView.spoiler")}</Text>
        </Pressable>
      ) : (
        <>
          {meme.topText && !isClip ? (
            <Text style={[textStyle, styles.top]} numberOfLines={3} adjustsFontSizeToFit>
              {meme.topText.toLocaleUpperCase(dateLocale())}
            </Text>
          ) : null}
          {fxLayers && width > 0 ? <FxOverlays layers={fxLayers} w={width} h={width / meme.aspect} /> : null}
          {meme.bottomText ? (
            <Text style={[textStyle, styles.bottom]} numberOfLines={3} adjustsFontSizeToFit>
              {meme.bottomText.toLocaleUpperCase(dateLocale())}
            </Text>
          ) : null}
          {voice !== "none" && (meme.id || audio) ? <MemeVoice memeId={meme.id} audio={audio} mode={voice} /> : null}
        </>
      )}
    </View>
  );
  if (!isClip || !meme.topText) return box;
  return (
    <View style={[styles.clipWrap, { borderRadius: radius }]}>
      <CaptionBand text={meme.topText} style={clipFor?.style} width={width} lines={voice === "badge" ? 2 : 4} />
      {box}
    </View>
  );
}

const SERIF = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, serif" });
const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "Menlo, monospace" });

/** Kesit yazı şeridi: seçilen zemin rengi, yazı stili ve hizalamayla (editör önizlemesi de bunu kullanır). */
export function CaptionBand({
  text,
  style,
  width,
  lines = 4,
}: {
  text: string;
  style?: CaptionStyle | null;
  width: number;
  lines?: number;
}) {
  const s = style ?? DEFAULT_CAPTION;
  const px = Math.max(13, Math.min(26, width * 0.056));
  return (
    <Text
      style={[
        styles.band,
        {
          backgroundColor: s.bg,
          color: captionInk(s.bg),
          textAlign: s.align,
          fontSize: px,
          lineHeight: px * 1.2,
          paddingHorizontal: px * 0.6,
        },
        s.font === "meme" && { fontWeight: "900", letterSpacing: 0.5 },
        s.font === "serif" && { fontFamily: SERIF, fontStyle: "italic", fontWeight: "700" },
        s.font === "mono" && { fontFamily: MONO, fontWeight: "700", fontSize: px * 0.92 },
      ]}
      numberOfLines={lines}
      adjustsFontSizeToFit
    >
      {s.font === "meme" ? text.toLocaleUpperCase(dateLocale()) : text}
    </Text>
  );
}

function FxOverlays({ layers, w, h }: { layers: TimedOverlay[]; w: number; h: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {layers.map((o, i) => (
        <View key={i} style={[styles.anchor, { left: o.x * w - w, top: o.y * h - h, width: w * 2, height: h * 2 }]}>
          <View style={{ transform: [{ rotate: `${o.rotation ?? 0}deg` }] }}>
            <FxAnim anim={o.anim}>
              <LayerBody layer={o} w={w} />
            </FxAnim>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: "absolute", alignItems: "center", justifyContent: "center" },
  box: { width: "100%", overflow: "hidden", backgroundColor: colors.surface },
  clipWrap: { width: "100%", overflow: "hidden" },
  band: { fontWeight: "800", paddingVertical: 10 },
  text: {
    position: "absolute",
    left: "4%",
    right: "4%",
    color: "#fff",
    fontWeight: "900",
    textAlign: "center",
    textShadowColor: "#000",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  top: { top: "4%" },
  bottom: { bottom: "4%" },
  spoiler: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 6 },
  spoilerText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
