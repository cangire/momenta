import { Animated, StyleSheet, View } from "react-native";

import { smooth, type Track } from "@/lib/momo-gesture";

/** Ekranı üç kez tırmalar: çekişin anları (0 → 1), yeri ve boyu (tuval birimi, scripts/momo-kedi.mjs). */
export const SWIPES = [
  { from: 0.18, to: 0.3, x: -59, top: -73, bottom: -33 },
  { from: 0.41, to: 0.52, x: -53, top: -72, bottom: -32 },
  { from: 0.63, to: 0.74, x: -59, top: -73, bottom: -33 },
];
/** İzler bu kadar durur, sonra bu sürede silinir. */
const STAY = 0.1;
const FADE = 0.14;
const CLAWS = [-8, 0, 8];

/** Ekranda kalan pençe izleri: pati inerken uzar, sonra silinir. Her temada seçilsin diye beyaz, koyu kenarlı. */
export function ScratchMarks({ at, size }: { at: Animated.Value; size: number }) {
  const unit = size / 146;
  return (
    <View style={styles.fill} testID="momo-marks">
      {SWIPES.map(({ from, to, x, top, bottom }) => {
        const [when, grown] = smooth([
          [0, from, to, 1],
          [0, 0, 1, 1],
        ]);
        return CLAWS.map((dx) => (
          <Animated.View
            key={`${from}${dx}`}
            style={[
              styles.mark,
              {
                left: (x + 73 + dx - 2.4) * unit,
                // Ortadaki pençe biraz önde.
                top: (top + 142 - (dx ? 0 : 4)) * unit,
                width: 4.8 * unit,
                height: (bottom - top) * unit,
                borderRadius: 2.4 * unit,
                padding: 0.9 * unit,
                opacity: at.interpolate({
                  inputRange: [0, from, from + 0.01, to + STAY, to + STAY + FADE, 1],
                  outputRange: [0, 0, 1, 1, 0, 0],
                }),
                transform: [{ rotate: "-6deg" }, { scaleY: at.interpolate({ inputRange: when, outputRange: grown }) }],
              },
            ]}
          >
            <View style={styles.cut} />
          </Animated.View>
        ));
      })}
    </View>
  );
}

/** Patinin içi (momo-arm.tsx ölçüsünde, dört kat büyük): bize doğru kaldırınca açılır, ekrana değince büyür. */
export const PAD_BOX = 150;
const PALM = 92;
type PadGesture = "scratch" | "paw" | "cheer" | "swat";
const OPEN: Record<PadGesture, Track> = {
  scratch: [
    [0, 0.08, 0.17, ...SWIPES.flatMap(({ from, to }) => [from, (from + to) / 2, to]), 0.84, 0.9, 1],
    [0, 0, 1.4, 1.4, 1.9, 1.5, 1.4, 1.9, 1.5, 1.4, 1.9, 1.5, 0.4, 0, 0],
  ],
  cheer: [
    [0, 0.08, 0.22, 0.74, 0.86, 0.92, 1],
    [0, 0, 0.9, 0.9, 0.4, 0, 0],
  ],
  swat: [
    [0, 0.07, 0.18, 0.25, 0.3, 0.45, 0.5, 0.55, 0.68, 0.8, 0.86, 1],
    [0, 0, 1.1, 1.7, 1.4, 1.1, 1.7, 1.4, 1, 0.3, 0, 0],
  ],
  paw: [
    [0, 0.08, 0.2, 0.36, 0.5, 0.64, 0.76, 0.86, 0.92, 1],
    [0, 0, 1, 1.1, 1, 1.1, 1, 0.4, 0, 0],
  ],
};
export const showsPad = (gesture: string | null): gesture is PadGesture => !!gesture && gesture in OPEN;
/** Parmak uçları: patinin yönüne göre açı (derece). */
const TOES = [-54, -18, 18, 54];

export function PawPad({ gesture, at, outline }: { gesture: PadGesture; at: Animated.Value; outline: boolean }) {
  const [inputRange, open] = smooth(OPEN[gesture]);
  const spot = (angle: number, far: number, length: number, thick: number) => ({
    left: PAD_BOX / 2 + Math.cos((angle * Math.PI) / 180) * far - length / 2,
    top: PAD_BOX / 2 + Math.sin((angle * Math.PI) / 180) * far - thick / 2,
    width: length,
    height: thick,
    borderRadius: thick / 2,
    transform: [{ rotate: `${angle}deg` }],
  });
  const round = PALM + (outline ? 18 : 0);
  return (
    <Animated.View
      testID={outline ? undefined : "momo-pad"}
      style={[
        styles.fill,
        {
          opacity: at.interpolate({ inputRange, outputRange: open.map((v) => Math.min(1, v * 2.5)) }),
          transform: [{ scale: at.interpolate({ inputRange, outputRange: open.map((v) => 0.5 + v * 0.5) }) }],
        },
      ]}
    >
      {(outline && gesture === "scratch") || gesture === "swat"
        ? TOES.map((a) => <View key={a} style={[styles.claw, spot(a, 55, 30, 13)]} />)
        : null}
      <View style={[styles.palm, spot(0, 0, round, round), outline && styles.line]} />
      {outline ? null : (
        <>
          <View style={[styles.bean, spot(180, 12, 32, 42)]} />
          {TOES.map((a) => (
            <View key={a} style={[styles.bean, spot(a, 28, 19, 15)]} />
          ))}
        </>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  mark: {
    position: "absolute",
    transformOrigin: "50% 0% 0",
    backgroundColor: "rgba(20,28,45,0.55)",
  },
  cut: { flex: 1, borderRadius: 4, backgroundColor: "#FFFFFF" },
  palm: { position: "absolute", backgroundColor: "#F2A33A" },
  line: { backgroundColor: "#4A2A0C" },
  bean: { position: "absolute", backgroundColor: "#F7B9A5" },
  claw: { position: "absolute", backgroundColor: "#FFFFFF", borderWidth: 5, borderColor: "#4A2A0C" },
});
