import { Image } from "expo-image";
import { useRef, useState } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";

import { colors } from "@/constants/colors";
import { fitRegion, type CropRegion } from "@/lib/meme-fx";

type Drag = "move" | "tl" | "br";
const FULL: CropRegion = { x: 0, y: 0, w: 1, h: 1 };
const HANDLE = 28;
const grip = {
  onStartShouldSetResponder: () => true,
  onMoveShouldSetResponder: () => true,
  onResponderTerminationRequest: () => false,
};

/**
 * Serbest kırpma: görselin tamamı, üstünde sürüklenebilen kutu. Kutunun içi taşır, sol üst / sağ alt köşe boyutlandırır.
 * Kutunun dışı karartılır.
 */
export function CropBox({
  imageUrl,
  aspect,
  value,
  onChange,
}: {
  imageUrl: string;
  /** Görselin kendi oranı (genişlik / yükseklik). */
  aspect: number;
  value: CropRegion | null;
  onChange: (r: CropRegion) => void;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const r = value ?? FULL;
  const start = useRef<{ kind: Drag; r: CropRegion; x: number; y: number } | null>(null);

  function grant(kind: Drag, e: GestureResponderEvent) {
    start.current = { kind, r, x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
  }
  function release() {
    start.current = null;
  }
  function move(e: GestureResponderEvent) {
    const s = start.current;
    if (!s || size.w === 0) return;
    const dx = (e.nativeEvent.pageX - s.x) / size.w;
    const dy = (e.nativeEvent.pageY - s.y) / size.h;
    if (s.kind === "move") {
      onChange(fitRegion({ ...s.r, x: s.r.x + dx, y: s.r.y + dy }));
    } else if (s.kind === "br") {
      onChange(fitRegion({ ...s.r, w: Math.min(1 - s.r.x, s.r.w + dx), h: Math.min(1 - s.r.y, s.r.h + dy) }));
    } else {
      // Sol üst: karşı köşe sabit kalır.
      const x = Math.max(0, Math.min(s.r.x + s.r.w - 0.1, s.r.x + dx));
      const y = Math.max(0, Math.min(s.r.y + s.r.h - 0.1, s.r.y + dy));
      onChange(fitRegion({ x, y, w: s.r.x + s.r.w - x, h: s.r.y + s.r.h - y }));
    }
  }
  const left = r.x * size.w;
  const top = r.y * size.h;
  const width = r.w * size.w;
  const height = r.h * size.h;
  return (
    <View
      style={[styles.wrap, { aspectRatio: aspect }]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <Image source={imageUrl} style={StyleSheet.absoluteFill} contentFit="fill" />
      {size.w > 0 ? (
        <>
          <View pointerEvents="none" style={[styles.shade, { left: 0, top: 0, right: 0, height: top }]} />
          <View pointerEvents="none" style={[styles.shade, { left: 0, top: top + height, right: 0, bottom: 0 }]} />
          <View pointerEvents="none" style={[styles.shade, { left: 0, top, width: left, height }]} />
          <View pointerEvents="none" style={[styles.shade, { left: left + width, top, right: 0, height }]} />
          <View
            style={[styles.box, { left, top, width, height }]}
            {...grip}
            onResponderGrant={(e) => grant("move", e)}
            onResponderMove={(e) => move(e)}
            onResponderRelease={release}
          >
            <View style={[styles.grid, { left: "33.3%" }]} pointerEvents="none" />
            <View style={[styles.grid, { left: "66.6%" }]} pointerEvents="none" />
          </View>
          <View
            style={[styles.handle, { left: left - HANDLE / 2, top: top - HANDLE / 2 }]}
            {...grip}
            onResponderGrant={(e) => grant("tl", e)}
            onResponderMove={(e) => move(e)}
            onResponderRelease={release}
          />
          <View
            style={[styles.handle, { left: left + width - HANDLE / 2, top: top + height - HANDLE / 2 }]}
            {...grip}
            onResponderGrant={(e) => grant("br", e)}
            onResponderMove={(e) => move(e)}
            onResponderRelease={release}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", overflow: "hidden", borderRadius: 12, backgroundColor: colors.surface },
  shade: { position: "absolute", backgroundColor: "rgba(0,0,0,0.6)" },
  box: { position: "absolute", borderWidth: 2, borderColor: "#fff" },
  grid: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  handle: {
    position: "absolute",
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    backgroundColor: colors.accentFill,
    borderWidth: 3,
    borderColor: "#fff",
  },
});
