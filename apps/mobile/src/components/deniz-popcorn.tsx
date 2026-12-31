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
  /** Kutudaki yeri (kedi boyuna oran); `from` anında buradan çıkar, `to` anında kaybolur. */
  slot: [x: number, y: number];
  from: number;
  to: number;
  /** Yana gidiş, yukarı ilk hız, düşüş ve yarıçap. */
  dx: number;
  up: number;
  down: number;
  r: number;
}
/** Tuvaldeki yer → orana (scripts/deniz-kedi.mjs, VIEW). */
const slot = (x: number, y: number): [number, number] => [(x + 73) / 146, (y + 142) / 146];
const pop = (x: number, y: number, dx: number, up: number, r: number): Kernel => ({
  slot: slot(x, y),
  from: HIT,
  to: 0.72,
  dx,
  up,
  down: 0.35,
  r,
});
const spill = (x: number, y: number, from: number, dx: number, up: number, r: number): Kernel => ({
  slot: slot(x, y),
  from,
  to: from + 0.18,
  dx,
  up,
  down: 1.25,
  r,
});
/** Kutudaki taneler, alttan üste. Üst sıra vuruşta havaya sıçrar, kalanı kutu düşerken dökülür; kutu boş kalır. */
export const KERNELS: Kernel[] = [
  spill(-60, -20.5, 0.79, 0.2, 0.5, 0.03),
  spill(-67, -21, 0.775, -0.1, 0.45, 0.031),
  spill(-53, -21, 0.76, 0.1, 0.8, 0.031),
  spill(-63.5, -21.5, 0.745, -0.02, 0.5, 0.032),
  spill(-56.5, -21.5, 0.73, 0.27, 0.6, 0.031),
  spill(-65, -25.5, 0.715, -0.08, 0.9, 0.03),
  spill(-55, -25.5, 0.7, 0.16, 0.75, 0.031),
  spill(-60, -25.5, 0.685, -0.13, 0.5, 0.032),
  pop(-66, -28, -0.2, 1.15, 0.03),
  pop(-54, -28, 0.07, 0.95, 0.029),
  pop(-62, -30.5, -0.33, 0.8, 0.032),
  pop(-57.5, -31, -0.1, 1.4, 0.031),
];

/** Deniz'in ittiği patlamış mısır kutusu; `at` jestin 0 → 1 ilerleyişi. Kedinin sağında, aynalı durur. */
export function DenizPopcorn({ at, size }: { at: Animated.Value; size: number }) {
  const px = ([inputRange, y]: Track, start = 0) =>
    at.interpolate({ inputRange, outputRange: y.map((v) => (start + v) * size) });
  const place = ({ slot: [x, y], r }: Kernel) => ({
    left: (x - r) * size,
    top: (y - r) * size,
    width: size * r * 2,
    height: size * r * 2,
    borderRadius: size * r,
  });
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
        {KERNELS.map((k) => (
          <Animated.View
            key={k.slot.join()}
            testID="deniz-popcorn-inside"
            style={[
              styles.kernel,
              place(k),
              { opacity: at.interpolate({ inputRange: [0, k.from, k.from + 0.01, 1], outputRange: [1, 1, 0, 0] }) },
            ]}
          />
        ))}
      </Animated.View>
      {KERNELS.map((k) => {
        const { from, to, dx, up, down } = k;
        // Kutunun o an bulunduğu yerden çıkar.
        const x = valueAt(SLIDE, from);
        return (
          <Animated.View
            key={k.slot.join()}
            style={[
              styles.kernel,
              place(k),
              {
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
                  { translateY: px(fall(from, to, down, up), valueAt(FALL, from)) },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  mirror: { transform: [{ scaleX: -1 }] },
  kernel: {
    position: "absolute",
    backgroundColor: "#FFF1C2",
    borderWidth: 0.8,
    borderColor: "#C99A3B",
  },
});
