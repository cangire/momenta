import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useRef, useState, type Ref } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";

import { colors } from "@/constants/colors";
import { FxAnim, FxBubble } from "@/components/fx-layer";
import { filterOverlay, fontFamily, type FilterKey, type FontKey } from "@/lib/editor-presets";
import { memeUpper, t } from "@/lib/i18n";
import type { AnimKey, BubbleKey, BubbleShape, CropRegion } from "@/lib/meme-fx";
import type { ViewHandle } from "@/lib/snapshot";

/** Meme editöründe serbestçe yerleştirilen katman: yazı, çıkartma (emoji), fotoğraf ya da tepki balonu. */
export interface MemeLayer {
  id: string;
  kind: "text" | "sticker" | "image" | "bubble";
  /** Tepki balonunun türü (renk). */
  bubble?: BubbleKey;
  /** Balonun şekli (yoksa konuşma balonu); rengi `color` (yoksa türün rengi). */
  shape?: BubbleShape;
  /** Döngüde oynayan hazır animasyon: bu katman görsele basılmaz, paylaşılan memenin üstünde oynar. */
  anim?: AnimKey;
  /** Yazı ya da emoji. */
  text?: string;
  uri?: string;
  /** Fotoğraf: genişlik / yükseklik. */
  aspect?: number;
  round?: boolean;
  color?: string;
  /** Yazı: klasik meme (beyaz, kalın gölge) yerine renkli kutu içinde. */
  boxed?: boolean;
  /** Merkez noktası, tuvalin genişliğine / yüksekliğine oranla (0–1). */
  x: number;
  y: number;
  /** Tuval genişliğine oranla: yazı ve emojide yazı boyutu, fotoğrafta genişlik. */
  size: number;
  /** Derece. */
  rotation: number;
  /** Gelişmiş editör (Üretici): yazı tipi, hizalama, saydamlık (0–1), kontur / gölge (varsayılan açık). */
  font?: FontKey;
  align?: "left" | "center" | "right";
  opacity?: number;
  outline?: boolean;
}

export const TEXT_COLORS = ["#ffffff", "#000000", "#facc15", "#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Tuval: arka plan görseli + katmanlar. Tek parmakla sürükle, iki parmakla büyüt / döndür; dokununca seçilir.
 * Paylaşırken bu görünümün resmi çekilir (seçim çerçevesi görünmesin diye önce seçim kaldırılır).
 */
export function MemeCanvas({
  imageUrl,
  aspect,
  layers,
  selected,
  onSelect,
  onChange,
  canvasRef,
  background,
  filter,
  frame,
  region,
  imageAspect,
  hidden,
  onDelete,
  onGesture,
  onEdit,
}: {
  /** Boşsa düz arka plan (şablon). */
  imageUrl?: string | null;
  aspect: number;
  /** Görselsiz şablonun arka plan rengi. */
  background?: string;
  filter?: FilterKey;
  /** Çerçeve rengi (görüntünün kenarında; paylaşılan resme dahil). */
  frame?: string | null;
  layers: MemeLayer[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (layer: MemeLayer) => void;
  canvasRef?: Ref<ViewHandle>;
  /** Serbest kırpma: görselin görünen bölümü (görselin kendi oranı `imageAspect` ile). */
  region?: CropRegion | null;
  imageAspect?: number;
  /** Resim çekilirken gizlenecek katmanlar (animasyonlular; onlar ayrıca kaydedilir). */
  hidden?: string[];
  /** Seçili katmanın köşesindeki "×": aşağıdaki panele inmeden sil. */
  onDelete?: (id: string) => void;
  /** Katman sürüklenirken / büyütülürken true: sayfa kaydırması kapatılsın (yoksa sayfa da kayıyor). */
  onGesture?: (active: boolean) => void;
  /** Yazıya / balona sürüklemeden dokununca: yazıyı yerinde düzenle. */
  onEdit?: (id: string) => void;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const r = region && imageAspect ? region : null;
  return (
    <View
      ref={canvasRef}
      collapsable={false}
      testID="meme-canvas"
      style={[
        styles.canvas,
        { aspectRatio: aspect, backgroundColor: background ?? colors.surface },
        frame ? { borderWidth: 10, borderColor: frame, borderRadius: 0 } : null,
      ]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {imageUrl && r && size.w > 0 ? (
        <Image
          source={imageUrl}
          style={{
            position: "absolute",
            width: size.w / r.w,
            height: size.h / r.h,
            left: (-r.x * size.w) / r.w,
            top: (-r.y * size.h) / r.h,
          }}
          contentFit="fill"
        />
      ) : imageUrl && !r ? (
        <Image source={imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      {filterOverlay(filter) ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: filterOverlay(filter)! }]} />
      ) : null}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => onSelect(null)} />
      {size.w > 0
        ? layers
            .filter((l) => !hidden?.includes(l.id))
            .map((l) => (
              <LayerView
                key={l.id}
                layer={l}
                w={size.w}
                h={size.h}
                selected={selected === l.id}
                onSelect={() => onSelect(l.id)}
                onChange={onChange}
                onDelete={onDelete ? () => onDelete(l.id) : undefined}
                onGesture={onGesture}
                onEdit={onEdit && (l.kind === "text" || l.kind === "bubble") ? () => onEdit(l.id) : undefined}
              />
            ))
        : null}
    </View>
  );
}

function LayerView({
  layer,
  w,
  h,
  selected,
  onSelect,
  onChange,
  onDelete,
  onGesture,
  onEdit,
}: {
  layer: MemeLayer;
  w: number;
  h: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (layer: MemeLayer) => void;
  onDelete?: () => void;
  onGesture?: (active: boolean) => void;
  onEdit?: () => void;
}) {
  // Parmak yer değiştirdi mi (dokunma mı, sürükleme mi) ve iki parmak kullanıldı mı.
  const moved = useRef(false);
  // Hareketin başladığı an: katmanın o anki hâli ve parmak konumları (yalnızca olay işleyicilerinde kullanılır).
  const start = useRef<{ layer: MemeLayer; x: number; y: number; dist: number; angle: number; two: boolean } | null>(
    null,
  );

  function begin(e: GestureResponderEvent) {
    const t = e.nativeEvent.touches;
    const two = t.length >= 2;
    start.current = {
      layer,
      x: e.nativeEvent.pageX,
      y: e.nativeEvent.pageY,
      two,
      dist: two ? Math.hypot(t[1].pageX - t[0].pageX, t[1].pageY - t[0].pageY) : 0,
      angle: two ? Math.atan2(t[1].pageY - t[0].pageY, t[1].pageX - t[0].pageX) : 0,
    };
  }

  function move(e: GestureResponderEvent) {
    const t = e.nativeEvent.touches;
    let s = start.current;
    if (t.length >= 2 || (s && Math.hypot(e.nativeEvent.pageX - s.x, e.nativeEvent.pageY - s.y) > 6))
      moved.current = true;
    // Parmak sayısı değişti: yeni başlangıç noktası al (zıplamasın).
    if (!s || t.length >= 2 !== s.two) {
      begin(e);
      s = start.current!;
      s.layer = layer;
      return;
    }
    if (s.two && t.length >= 2) {
      const dist = Math.hypot(t[1].pageX - t[0].pageX, t[1].pageY - t[0].pageY);
      const angle = Math.atan2(t[1].pageY - t[0].pageY, t[1].pageX - t[0].pageX);
      onChange({
        ...s.layer,
        size: clamp(s.layer.size * (dist / Math.max(1, s.dist)), 0.03, 1.5),
        rotation: s.layer.rotation + ((angle - s.angle) * 180) / Math.PI,
      });
    } else {
      onChange({
        ...s.layer,
        x: clamp(s.layer.x + (e.nativeEvent.pageX - s.x) / w, 0, 1),
        y: clamp(s.layer.y + (e.nativeEvent.pageY - s.y) / h, 0, 1),
      });
    }
  }

  return (
    // Merkezi (x, y) olan geniş, görünmez bir alan: içerik tam ortasına yerleşir.
    <View
      pointerEvents="box-none"
      style={[styles.anchor, { left: layer.x * w - w, top: layer.y * h - h, width: w * 2, height: h * 2 }]}
    >
      <View
        style={[
          { transform: [{ rotate: `${layer.rotation}deg` }], opacity: layer.opacity ?? 1 },
          selected && styles.selected,
        ]}
        testID={`meme-layer-${layer.id}`}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          onSelect();
          onGesture?.(true);
          moved.current = false;
          begin(e);
        }}
        onResponderMove={move}
        onResponderRelease={() => {
          start.current = null;
          onGesture?.(false);
          // Sürüklemeden dokunuldu: yazıyı yerinde düzenle.
          if (!moved.current) onEdit?.();
        }}
        onResponderTerminate={() => {
          start.current = null;
          onGesture?.(false);
        }}
      >
        <FxAnim anim={layer.anim}>
          <LayerBody layer={layer} w={w} />
        </FxAnim>
        {selected && onDelete ? (
          <Pressable
            onPress={onDelete}
            hitSlop={10}
            style={styles.deleteBadge}
            accessibilityRole="button"
            accessibilityLabel={t("common.delete")}
            testID="layer-delete"
          >
            <Ionicons name="close" size={14} color="#fff" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Katmanın içeriği (editörde ve paylaşılan memenin üstündeki animasyonlu katmanlarda ortak). */
export function LayerBody({ layer, w }: { layer: Omit<MemeLayer, "id" | "x" | "y" | "rotation">; w: number }) {
  const px = layer.size * w;
  if (layer.kind === "bubble") {
    return (
      <FxBubble
        kind={layer.bubble}
        shape={layer.shape}
        color={layer.color}
        text={layer.text ?? ""}
        px={px}
        maxWidth={w * 0.9}
      />
    );
  }
  if (layer.kind === "image" && layer.uri) {
    const ar = layer.round ? 1 : (layer.aspect ?? 1);
    return (
      <Image
        source={layer.uri}
        style={{ width: px, height: px / ar, borderRadius: layer.round ? px / 2 : 6 }}
        contentFit="cover"
      />
    );
  } else if (layer.kind === "sticker") {
    return <Text style={{ fontSize: px, lineHeight: px * 1.15 }}>{layer.text}</Text>;
  } else {
    const color = layer.color ?? "#ffffff";
    const family = fontFamily(layer.font);
    // Klasik meme yazısı büyük harf; yazı tipi seçildiyse olduğu gibi.
    const upper = !layer.boxed && !family;
    return (
      <Text
        style={[
          styles.text,
          { fontSize: px, lineHeight: px * 1.15, maxWidth: w * 0.94, textAlign: layer.align ?? "center" },
          family ? { fontFamily: family } : null,
          layer.boxed
            ? { color: color === "#ffffff" ? "#000" : "#fff", backgroundColor: color, paddingHorizontal: px * 0.3 }
            : {
                color,
                textShadowColor: layer.outline === false ? "transparent" : color === "#000000" ? "#fff" : "#000",
              },
          layer.boxed && styles.boxed,
        ]}
      >
        {upper ? memeUpper(layer.text ?? "") : layer.text}
      </Text>
    );
  }
}

const styles = StyleSheet.create({
  canvas: { width: "100%", overflow: "hidden", borderRadius: 12, backgroundColor: colors.surface },
  anchor: { position: "absolute", alignItems: "center", justifyContent: "center", userSelect: "none" },
  selected: { borderWidth: 1.5, borderColor: colors.accent, borderStyle: "dashed", borderRadius: 4 },
  deleteBadge: {
    position: "absolute",
    top: -11,
    right: -11,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  text: {
    userSelect: "none",
    fontWeight: "900",
    textAlign: "center",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  boxed: { borderRadius: 8, overflow: "hidden", fontWeight: "800" },
});
