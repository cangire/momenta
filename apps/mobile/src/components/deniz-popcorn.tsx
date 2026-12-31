import { Animated, Image, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { smooth, type Track } from "@/lib/deniz-gesture";

const BOX: ImageSourcePropType = require("@/assets/images/deniz/popcorn.png");
/** Kutunun ortası (scripts/deniz-kedi.mjs tuvalinde -60,-12). */
const ORIGIN = ["8.9%", "89%", 0];

/** Pati değince iki kez azıcık, vurunca kenara kadar kayar; orada sallanır, sonra düşer. Uzaklıklar kedinin boyuna oran. */
const HIT = 0.5;
const DROP = 0.68;
const LAND = 0.84;
const SLIDE = smooth([
  [0, 0.19, 0.22, 0.3, 0.33, HIT, 0.57, DROP, 0.76, 1],
  [0, 0, -0.025, -0.025, -0.05, -0.05, -0.2, -0.21, -0.31, -0.34],
]);
const TILT = smooth([
  [0, 0.19, 0.21, 0.24, 0.3, 0.32, 0.35, HIT, 0.55, 0.59, 0.63, DROP, 0.76, LAND, 1],
  [0, 0, 7, 0, 0, 8, 0, 0, 12, -14, 5, -24, -130, -250, -250],
]);

/** Yer çekimi: hız düzenli artar. `up` ilk hız (yukarı), `down` süre sonundaki düşüş. */
export function fall(from: number, to: number, down: number, up = 0): Track {
  const steps = 10;
  const at = Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
  const y = at.map((_, i) => (down + up) * (i / steps) ** 2 - up * (i / steps));
  return [
    [0, ...at, 1],
    [0, ...y, y[steps]],
  ];
}
const FALL = fall(DROP, LAND, 1.5);
const valueAt = ([at, value]: Track, t: number) => {
  const i = Math.max(
    1,
    at.findIndex((x) => x >= t),
  );
  return value[i - 1] + ((value[i] - value[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1] || 1);
};

interface Kernel {
  from: number;
  to: number;
  /** Çıktığı yer: kutunun o anki yeri. */
  x: number;
  y: number;
  /** Yana gidiş, yukarı ilk hız, düşüş ve yarıçap. */
  dx: number;
  up: number;
  down: number;
  r: number;
}
const spill = (from: number, dx: number, up: number, r: number): Kernel => ({
  from,
  to: from + 0.18,
  x: valueAt(SLIDE, from),
  y: valueAt(FALL, from),
  dx,
  up,
  down: 1.25,
  r,
});
/** Taneler: ilk dördü vuruşta havaya sıçrar, kalanı kutu devrilip düşerken içinden dökülür. */
export const KERNELS: Kernel[] = [
  ...[
    { dx: -0.2, up: 1.15, r: 0.036 },
    { dx: -0.33, up: 0.8, r: 0.042 },
    { dx: 0.07, up: 0.95, r: 0.032 },
    { dx: -0.1, up: 1.4, r: 0.038 },
  ].map((k) => ({ ...k, from: HIT, to: 0.72, x: 0, y: 0, down: 0.35 })),
  spill(0.685, -0.13, 0.5, 0.036),
  spill(0.7, 0.16, 0.75, 0.04),
  spill(0.715, -0.08, 0.9, 0.032),
  spill(0.73, 0.27, 0.6, 0.036),
  spill(0.745, -0.02, 0.5, 0.042),
  spill(0.76, 0.1, 0.8, 0.034),
  spill(0.775, -0.1, 0.45, 0.038),
  spill(0.79, 0.2, 0.5, 0.032),
];

/** Deniz'in ittiği patlamış mısır kutusu; `at` jestin 0 → 1 ilerleyişi. Kedinin sağında, aynalı durur. */
export function DenizPopcorn({ at, size }: { at: Animated.Value; size: number }) {
  const px = ([inputRange, y]: Track, start = 0) =>
    at.interpolate({ inputRange, outputRange: y.map((v) => (start + v) * size) });
  return (
    <View style={[styles.fill, styles.mirror]} testID="deniz-popcorn">
      <Animated.View
        style={[
          styles.fill,
          {
            transformOrigin: ORIGIN,
            opacity: at.interpolate({ inputRange: [0, 0.05, 0.1, 0.8, LAND, 1], outputRange: [0, 0, 1, 1, 0, 0] }),
            transform: [
              { translateX: px(SLIDE) },
              { translateY: px(FALL) },
              { rotate: at.interpolate({ inputRange: TILT[0], outputRange: TILT[1].map((d) => `${d}deg`) }) },
            ],
          },
        ]}
      >
        <Image source={BOX} style={styles.fill} />
      </Animated.View>
      {KERNELS.map(({ from, to, x, y, dx, up, down, r }) => (
        <Animated.View
          key={`${from}${dx}`}
          style={[
            styles.kernel,
            {
              width: size * r * 2,
              height: size * r * 2,
              borderRadius: size * r,
              opacity: at.interpolate({
                inputRange: [0, from, from + 0.01, to - 0.05, to, 1],
                outputRange: [0, 0, 1, 1, 0, 0],
              }),
              transform: [
                {
                  translateX: at.interpolate({
                    inputRange: [0, from, to, 1],
                    outputRange: [x, x, x + dx, x + dx].map((v) => v * size),
                  }),
                },
                { translateY: px(fall(from, to, down, up), y) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  mirror: { transform: [{ scaleX: -1 }] },
  kernel: {
    position: "absolute",
    left: "6%",
    top: "79%",
    backgroundColor: "#FFF1C2",
    borderWidth: 0.8,
    borderColor: "#C99A3B",
  },
});
