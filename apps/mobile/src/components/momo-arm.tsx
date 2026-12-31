import { Animated, Image, type ImageSourcePropType, StyleSheet } from "react-native";

import { smooth, type Track } from "@/lib/momo-gesture";

const ARM: ImageSourcePropType = require("@/assets/images/momo/arm.png");
const HAND: ImageSourcePropType = require("@/assets/images/momo/hand.png");
/** Omuz (-25,-27) ve bilek (-41,-27); scripts/momo-kedi.mjs. */
const SHOULDER = ["32.9%", "78.8%", 0];
const WRIST = ["21.9%", "78.8%", 0];
/** Kol gizliyken resmi bu kadar içeride (birim). */
export const HIDDEN = 30;

interface Arm {
  /** Ne kadar uzandığı (tuval birimi; 0 gövdenin arkasında gizli). */
  reach: Track;
  /** Omuzdan eğimi (derece; artı yukarı). */
  lift: Track;
  /** Bilekten kıvrımı (derece; eksi aşağı sarkar). */
  curl: Track;
}

export const ARMS: Record<"push" | "chase", Arm> = {
  // İki yoklama, yavaş itiş, minik dokunuş. Kutuya değdiği anlar momo-popcorn.tsx'teki SLIDE ile aynı.
  push: {
    reach: [
      [0, 0.05, 0.13, 0.17, 0.21, 0.25, 0.28, 0.32, 0.36, 0.4, 0.56, 0.595, 0.625, 0.65, 0.7, 0.86, 1],
      [0, 0, 19, 24, 27, 21, 27, 30.5, 26, 30.5, 51, 45, 51, 54, 50, 0, 0],
    ],
    lift: [
      [0, 0.05, 0.13, 0.17, 0.21, 0.25, 0.28, 0.36, 0.4, 0.56, 0.595, 0.625, 0.7, 0.86, 1],
      [-10, -10, -2, -12, -13, -2, -12, -5, -13, -12, -4, -11, -11, -10, -10],
    ],
    curl: [
      [0, 0.13, 0.17, 0.21, 0.25, 0.28, 0.32, 0.36, 0.4, 0.56, 0.595, 0.625, 0.65, 0.7, 0.86, 1],
      [-30, -34, -2, 6, -30, -2, 6, -26, 0, 8, -34, 0, 18, 0, -30, -30],
    ],
  },
  // Kelebeğe iki kez uzanır; el açılır, kapanır, boş kalır.
  chase: {
    reach: [
      [0, 0.18, 0.28, 0.33, 0.37, 0.44, 0.5, 0.56, 0.6, 0.72, 1],
      [0, 0, 28, 41, 38, 22, 32, 49, 46, 0, 0],
    ],
    lift: [
      [0, 0.18, 0.28, 0.33, 0.37, 0.44, 0.5, 0.56, 0.6, 0.72, 1],
      [-5, -5, 32, 42, 34, 16, 28, 41, 34, -5, -5],
    ],
    curl: [
      [0, 0.18, 0.29, 0.34, 0.37, 0.44, 0.52, 0.57, 0.61, 0.72, 1],
      [-30, -30, 22, -8, -46, -28, 24, -8, -46, -30, -30],
    ],
  },
};

/** Momo'nun uzanan kolu: gövdenin arkasından çıkıp oraya döner. `at` jestin 0 → 1 ilerleyişi. */
export function MomoArm({ gesture, at, size }: { gesture: keyof typeof ARMS; at: Animated.Value; size: number }) {
  const { reach, lift, curl } = ARMS[gesture];
  const turn = (moves: Track) => {
    const [inputRange, degrees] = smooth(moves);
    return { rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }) };
  };
  const [inputRange, out] = smooth(reach);
  const translateX = at.interpolate({ inputRange, outputRange: out.map((v) => ((HIDDEN - v) / 146) * size) });
  return (
    <Animated.View
      testID={`momo-${gesture}`}
      style={[styles.fill, { transformOrigin: SHOULDER, transform: [turn(lift), { translateX }] }]}
    >
      <Image source={ARM} style={styles.fill} />
      <Animated.Image source={HAND} style={[styles.fill, { transformOrigin: WRIST, transform: [turn(curl)] }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
});
