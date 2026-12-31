import { Animated, type ImageSourcePropType, StyleSheet } from "react-native";

import type { MomoMood } from "@/lib/momo";
import { type Track, useWave } from "@/lib/momo-gesture";

/** Kulakların dibi: scripts/momo-kedi.mjs tuvalinde (±27,-97). */
const EARS: Record<"left" | "right", { source: ImageSourcePropType; origin: (string | number)[]; out: 1 | -1 }> = {
  left: { source: require("@/assets/images/momo/ear-left.png"), origin: ["31.5%", "30.8%", 0], out: -1 },
  right: { source: require("@/assets/images/momo/ear-right.png"), origin: ["68.5%", "30.8%", 0], out: 1 },
};
/** Seğirmeler (dışa doğru derece): önce sol tek başına iki kez, sonra ikisi, sonra sağ. Arası kıpırtısız. */
export const FLICKS: Record<"left" | "right", Track> = {
  left: [
    [0, 0.2, 0.213, 0.23, 0.243, 0.265, 0.55, 0.567, 0.6, 0.625, 1],
    [0, 0, 17, 2, 14, 0, 0, 13, 13, 0, 0],
  ],
  right: [
    [0, 0.55, 0.567, 0.6, 0.625, 0.85, 0.863, 0.88, 0.893, 0.915, 1],
    [0, 0, 13, 13, 0, 0, 17, 2, 14, 0, 0],
  ],
};
const ROUND: Record<MomoMood, number> = { idle: 8000, happy: 4500, sleep: 14000 };

/** Momo'nun kulakları: yüzün arkasında durur, arada bir seğirir. */
export function MomoEars({ mood, still, onLoad }: { mood: MomoMood; still: boolean; onLoad: (part: string) => void }) {
  const wave = useWave(ROUND[mood], still);
  return (["left", "right"] as const).map((side) => {
    const { source, origin, out } = EARS[side];
    const [inputRange, angle] = FLICKS[side];
    const rotate = wave.interpolate({ inputRange, outputRange: angle.map((d) => `${d * out}deg`) });
    return (
      <Animated.Image
        key={side}
        source={source}
        fadeDuration={0}
        onLoad={() => onLoad(`ear-${side}`)}
        style={[styles.ear, { transformOrigin: origin, transform: [{ rotate }] }]}
      />
    );
  });
}

const styles = StyleSheet.create({ ear: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } });
