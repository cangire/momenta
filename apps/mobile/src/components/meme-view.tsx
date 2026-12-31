import Ionicons from "@expo/vector-icons/Ionicons";
import type { MemeImage } from "@momenta/shared";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View, type TextStyle } from "react-native";

import { KlipyWatermark } from "@/components/chat-gif";
import { FxAnim } from "@/components/fx-layer";
import { LayerBody } from "@/components/meme-canvas";
import { MemeVoice } from "@/components/meme-voice";
import { Pressable } from "@/components/pressable";
import type { TimedOverlay } from "@/components/timed-overlays";
import { colors } from "@/constants/colors";
import { memeUpper, t } from "@/lib/i18n";
import { isKlipyUrl } from "@/lib/klipy";
import { getMemeAudio, getMemeCaption, getMemeFx, type MemeAudio } from "@/lib/meme-audio";
import { useMemeFonts, type MemeFontName } from "@/lib/meme-fonts";
import { captionInk, DEFAULT_CAPTION, type CaptionFont, type CaptionStyle } from "@/lib/meme-fx";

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
  // KLIPY GIF'inde de yazı GIF'in üstüne değil şeride yazılır (GIF olduğu gibi gösterilir).
  const klipy = isKlipyUrl(meme.imageUrl);
  const [clipFor, setClipFor] = useState<{ id: string; clip: boolean; style: CaptionStyle | null } | null>(null);
  useEffect(() => {
    if (!meme.id || !meme.topText) return;
    let cancelled = false;
    const id = meme.id;
    Promise.all([getMemeAudio(id), getMemeCaption(id)]).then(
      ([a, style]) => !cancelled && (a?.clip || klipy) && setClipFor({ id, clip: !!a?.clip, style }),
    );
    return () => {
      cancelled = true;
    };
  }, [meme.id, meme.topText, klipy]);
  const isClip = !!meme.id && (klipy || clipFor?.id === meme.id);
  const bandStyle = clipFor && clipFor.id === meme.id ? clipFor.style : null;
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
        recyclingKey={meme.imageUrl}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        blurRadius={hidden ? 40 : 0}
        transition={150}
      />
      {hidden ? (
        <Pressable style={styles.spoiler} onPress={() => setRevealed(true)}>
          <Ionicons name="eye-off-outline" size={22} color={colors.onImage} />
          <Text style={styles.spoilerText}>{t("memeView.spoiler")}</Text>
        </Pressable>
      ) : (
        <>
          {meme.topText && !isClip ? (
            <Text style={[textStyle, styles.top]} numberOfLines={3} adjustsFontSizeToFit>
              {memeUpper(meme.topText)}
            </Text>
          ) : null}
          {fxLayers && width > 0 ? <FxOverlays layers={fxLayers} w={width} h={width / meme.aspect} /> : null}
          {meme.bottomText ? (
            <Text style={[textStyle, styles.bottom]} numberOfLines={3} adjustsFontSizeToFit>
              {memeUpper(meme.bottomText)}
            </Text>
          ) : null}
          {klipy ? <KlipyWatermark size={width > 200 ? 40 : 28} /> : null}
          {voice !== "none" && (meme.id || audio) ? <MemeVoice memeId={meme.id} audio={audio} mode={voice} /> : null}
        </>
      )}
    </View>
  );
  if (!isClip || !meme.topText) return box;
  return (
    <View style={[styles.clipWrap, { borderRadius: radius }]}>
      <CaptionBand text={meme.topText} style={bandStyle} width={width} lines={voice === "badge" ? 2 : 4} />
      {box}
    </View>
  );
}

const font = (ios: string, android: string, web: string) => Platform.select({ ios, android, default: web });
const FONTS = {
  serif: font("Georgia", "serif", "Georgia, serif"),
  didot: font("Didot", "serif", "Didot, 'Bodoni 72', serif"),
  mono: font("Menlo", "monospace", "Menlo, monospace"),
  futura: font("Futura-Bold", "sans-serif-medium", "Futura, 'Century Gothic', sans-serif"),
  hand: font("Marker Felt", "casual", "'Marker Felt', 'Comic Sans MS', cursive"),
  script: font("SnellRoundhand-Bold", "cursive", "'Snell Roundhand', 'Brush Script MT', cursive"),
};

/** Yazı stilinin görünümü (şerit ve editördeki seçim düğmeleri). `ink`: zemine göre yazı rengi. */
export function captionFontStyle(f: CaptionFont, px: number, ink: string, fonts = true): TextStyle {
  const light = ink === "#000000";
  // Paketle gelen yazı tipi: yüklenmediyse sistem yazı tipine düşer.
  const pkg = (name: MemeFontName, fallback: TextStyle): TextStyle => (fonts ? { fontFamily: name } : fallback);
  switch (f) {
    case "meme":
      return { color: ink, fontWeight: "900", letterSpacing: 0.5 };
    case "outline":
      return {
        color: "#ffffff",
        fontWeight: "900",
        letterSpacing: 0.5,
        textShadowColor: "#000000",
        textShadowOffset: { width: 0, height: 0 },
        textShadowRadius: Math.max(2, px * 0.18),
      };
    case "neon":
      return {
        color: light ? "#c026d3" : "#ffe4fa",
        fontWeight: "800",
        textShadowColor: "#ff2bd6",
        textShadowOffset: { width: 0, height: 0 },
        textShadowRadius: px * 0.5,
      };
    case "condensed":
      return { color: ink, letterSpacing: 0.3, ...pkg("Anton", { fontWeight: "900" }) };
    case "comic":
      return {
        color: ink,
        letterSpacing: 1,
        fontSize: px * 1.15,
        ...pkg("Bangers", { fontWeight: "900", fontStyle: "italic" }),
      };
    case "bubbly":
      return {
        color: "#ffffff",
        letterSpacing: 0.5,
        textShadowColor: "#000000",
        textShadowOffset: { width: px * 0.08, height: px * 0.1 },
        textShadowRadius: 0.1,
        ...pkg("LuckiestGuy", { fontWeight: "900" }),
      };
    case "pixel":
      return {
        color: ink,
        fontSize: px * 0.62,
        lineHeight: px * 1.1,
        ...pkg("PressStart2P", { fontFamily: FONTS.mono }),
      };
    case "note":
      return { color: ink, fontSize: px * 1.3, lineHeight: px * 1.35, ...pkg("Caveat", { fontStyle: "italic" }) };
    case "futura":
      return { color: ink, fontFamily: FONTS.futura, fontWeight: "700" };
    case "serif":
      return { color: ink, fontFamily: FONTS.serif, fontStyle: "italic", fontWeight: "700" };
    case "didot":
      return { color: ink, fontFamily: FONTS.didot, fontWeight: "700" };
    case "hand":
      return { color: ink, fontFamily: FONTS.hand, fontWeight: "700" };
    case "script":
      return { color: ink, fontSize: px * 1.05, ...pkg("Pacifico", { fontFamily: FONTS.script, fontWeight: "700" }) };
    case "mono":
      return { color: ink, fontFamily: FONTS.mono, fontWeight: "700", fontSize: px * 0.92 };
    default:
      return { color: ink, fontWeight: "800" };
  }
}

/** Büyük harfle yazılan stiller (Türkçe yazıda i → İ; İngilizce yazıda I, `memeUpper`). */
const UPPER: CaptionFont[] = ["meme", "outline", "condensed", "comic", "bubbly"];
export const captionText = (f: CaptionFont, text: string) => (UPPER.includes(f) ? memeUpper(text) : text);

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
  const fonts = useMemeFonts();
  const px = Math.max(13, Math.min(26, width * 0.056));
  return (
    <Text
      style={[
        styles.band,
        { backgroundColor: s.bg, textAlign: s.align, fontSize: px, lineHeight: px * 1.25, paddingHorizontal: px * 0.6 },
        captionFontStyle(s.font, px, captionInk(s.bg), fonts),
      ]}
      numberOfLines={lines}
      adjustsFontSizeToFit
    >
      {captionText(s.font, text)}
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
  band: { paddingVertical: 10 },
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
  spoilerText: { color: colors.onImage, fontSize: 13, fontWeight: "700" },
});
