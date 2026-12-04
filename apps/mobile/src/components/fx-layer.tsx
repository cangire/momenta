import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { bubbleColor, type AnimKey, type BubbleKey, type BubbleShape } from "@/lib/meme-fx";

/** Hazır animasyonu döngüde oynatır (anim yoksa çocuğu olduğu gibi çizer). */
export function FxAnim({ anim, children }: { anim?: AnimKey | null; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (!anim) return;
    p.value = 0;
    const ease = Easing.inOut(Easing.quad);
    if (anim === "shake") {
      p.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 60 }),
          withTiming(-1, { duration: 120 }),
          withTiming(0, { duration: 60 }),
          withTiming(0, { duration: 500 }),
        ),
        -1,
      );
    } else if (anim === "flash") {
      p.value = withRepeat(withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 260 })), -1);
    } else {
      const ms = anim === "float" ? 1400 : anim === "wobble" ? 700 : anim === "pulse" ? 500 : 420;
      p.value = withRepeat(withTiming(1, { duration: ms, easing: ease }), -1, true);
    }
    return () => cancelAnimation(p);
  }, [anim, p]);

  const style = useAnimatedStyle(() => {
    const v = p.value;
    switch (anim) {
      case "shake":
        return { transform: [{ translateX: v * 7 }, { rotate: `${v * 4}deg` }] };
      case "bounce":
        return { transform: [{ translateY: -Math.abs(v) * 14 }] };
      case "pulse":
        return { transform: [{ scale: 1 + v * 0.14 }] };
      case "wobble":
        return { transform: [{ rotate: `${(v - 0.5) * 18}deg` }] };
      case "flash":
        return { opacity: 1 - v * 0.75 };
      case "float":
        return { transform: [{ translateY: (v - 0.5) * 10 }] };
      default:
        return {};
    }
  });
  if (!anim) return <>{children}</>;
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * Çizgi roman tarzı tepki balonu. Şekiller (svg olmadan, View'larla):
 *  - speech: yuvarlak, kuyruklu konuşma balonu
 *  - thought: kenarı kabarcıklı düşünce bulutu, altında küçük daireler
 *  - shout: sivri uçlu patlama (üst üste döndürülmüş kareler)
 *  - whisper: kesik çizgili fısıltı balonu
 *  - box: köşeli anlatım kutusu (kuyruksuz)
 * Bulut ve patlamada önce siyah (biraz büyük), sonra renkli parçalar, en üstte yazı gövdesi çizilir: dış çizgi temiz
 * çıkar, parçaların iç çizgileri görünmez.
 */
export function FxBubble({
  kind,
  shape,
  color,
  text,
  px,
  maxWidth,
}: {
  kind?: BubbleKey;
  shape?: BubbleShape;
  color?: string;
  text: string;
  px: number;
  maxWidth: number;
}) {
  const bg = color ?? bubbleColor(kind);
  const border = Math.max(2, px * 0.12);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const sh = shape ?? "speech";
  const label = (
    <Text
      style={[
        styles.bubbleText,
        { fontSize: px, lineHeight: px * 1.12 },
        sh === "whisper" && { fontStyle: "italic", fontWeight: "700" },
      ]}
    >
      {text}
    </Text>
  );

  if (sh === "box") {
    return (
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: bg,
            borderWidth: border,
            borderRadius: px * 0.12,
            paddingHorizontal: px * 0.4,
            maxWidth,
            transform: [{ rotate: "-2deg" }],
          },
        ]}
      >
        {label}
      </View>
    );
  }

  if (sh === "thought" || sh === "shout") {
    const pad = sh === "thought" ? px * 0.45 : px * 0.7;
    const parts: { key: string; style: object }[] = [];
    if (box) {
      if (sh === "thought") {
        // Gövdenin çevresine eşit aralıklı daireler.
        const r = px * 0.5;
        const step = r * 1.25;
        const pts: [number, number][] = [];
        const nx = Math.max(2, Math.ceil(box.w / step));
        const ny = Math.max(1, Math.ceil(box.h / step));
        for (let i = 0; i <= nx; i++) {
          pts.push([(box.w * i) / nx, 0], [(box.w * i) / nx, box.h]);
        }
        for (let j = 1; j < ny; j++) {
          pts.push([0, (box.h * j) / ny], [box.w, (box.h * j) / ny]);
        }
        for (const outline of [true, false]) {
          const rr = outline ? r + border : r;
          pts.forEach(([x, y], i) =>
            parts.push({
              key: `${outline ? "o" : "f"}${i}`,
              style: {
                position: "absolute",
                left: pad + x - rr,
                top: pad + y - rr,
                width: rr * 2,
                height: rr * 2,
                borderRadius: rr,
                backgroundColor: outline ? "#000" : bg,
              },
            }),
          );
        }
      } else {
        // Patlama: döndürülmüş kareler yıldız uçları oluşturur; yatayda gövdeye göre uzatılır.
        const s = box.h * 1.35;
        const stretch = (box.w + box.h * 0.5) / box.h;
        for (const outline of [true, false]) {
          const side = outline ? s + border * 2.4 : s;
          [0, 30, 60].forEach((deg) =>
            parts.push({
              key: `${outline ? "o" : "f"}${deg}`,
              style: {
                position: "absolute",
                left: pad + box.w / 2 - side / 2,
                top: pad + box.h / 2 - side / 2,
                width: side,
                height: side,
                backgroundColor: outline ? "#000" : bg,
                transform: [{ scaleX: stretch }, { rotate: `${deg + 15}deg` }],
              },
            }),
          );
        }
      }
    }
    return (
      <View style={{ padding: pad, transform: [{ rotate: sh === "shout" ? "-6deg" : "-3deg" }] }}>
        {parts.map((p) => (
          <View key={p.key} style={p.style} />
        ))}
        <View
          onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          style={{ backgroundColor: bg, paddingHorizontal: px * 0.2, paddingVertical: 2, maxWidth: maxWidth - pad * 2 }}
        >
          {label}
        </View>
        {sh === "thought" ? (
          <>
            <View
              style={[
                styles.dot,
                { left: pad * 0.6, bottom: -px * 0.2, width: px * 0.55, height: px * 0.55, borderWidth: border },
                { backgroundColor: bg },
              ]}
            />
            <View
              style={[
                styles.dot,
                { left: pad * 0.1, bottom: -px * 0.65, width: px * 0.32, height: px * 0.32, borderWidth: border },
                { backgroundColor: bg },
              ]}
            />
          </>
        ) : null}
      </View>
    );
  }

  const whisper = sh === "whisper";
  return (
    <View style={{ alignItems: "flex-start", transform: [{ rotate: "-4deg" }] }}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: bg,
            borderWidth: border,
            borderRadius: px * (whisper ? 0.9 : 0.7),
            paddingHorizontal: px * 0.45,
            maxWidth,
          },
          whisper && { borderStyle: "dashed" },
        ]}
      >
        {label}
      </View>
      <View
        style={[
          styles.tail,
          {
            width: px * 0.7,
            height: px * 0.7,
            marginTop: -px * 0.42,
            marginLeft: px * 0.7,
            backgroundColor: bg,
            borderRightWidth: border,
            borderBottomWidth: border,
          },
          whisper && { borderStyle: "dashed" },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { borderColor: "#000", paddingVertical: 4, zIndex: 1 },
  bubbleText: { color: "#000", fontWeight: "900", textAlign: "center", userSelect: "none" },
  dot: { position: "absolute", borderColor: "#000", borderRadius: 999 },
  tail: { borderColor: "#000", transform: [{ rotate: "45deg" }, { skewX: "12deg" }] },
});
