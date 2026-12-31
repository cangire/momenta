import { Animated, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { SNEEZE } from "@/lib/momo-flight";
import { type MomoGesture, smooth, type Track } from "@/lib/momo-gesture";

const NOSE: ImageSourcePropType = require("@/assets/images/momo/nose.png");
/** Burnun ortası: scripts/momo-kedi.mjs tuvalinde (0,-65). */
const MIDDLE = { x: 73, y: 77 };
const ORIGIN = ["50%", `${(MIDDLE.y / 146) * 100}%`, 0];

/** Verilen anlarda bir kez kalkıp iner: 0 dinlenme, 1 en yukarıda. */
const twitches = (at: number[], half: number): Track => [
  [0, ...at.flatMap((t) => [t - half, t, t + half]), 1],
  [0, ...at.flatMap(() => [0, 1, 0]), 0],
];
/** Burnun kıpırdadığı anlar: koklarken üçer kez, kelebek konunca gıdıklanıp dört kez. */
export const TWITCHES: Partial<Record<MomoGesture, Track>> = {
  sniff: twitches([0.18, 0.26, 0.34, 0.6, 0.68, 0.76], 0.035),
  chase: twitches([0.67, 0.7, 0.73, 0.77, 0.82], 0.014),
};

interface Props {
  gesture: MomoGesture | null;
  at: Animated.Value;
  size: number;
  onLoad: (part: string) => void;
}

/** Momo'nun burnu: yüzün bütün hâllerinin üstünde durur; koklarken kalkar ve genişler. */
export function MomoNose({ gesture, at, size, onLoad }: Props) {
  const track = gesture ? TWITCHES[gesture] : undefined;
  const [inputRange, up] = track
    ? smooth(track, 3)
    : [
        [0, 1],
        [0, 0],
      ];
  const move = (rest: number, by: number) => at.interpolate({ inputRange, outputRange: up.map((v) => rest + v * by) });
  return (
    <Animated.Image
      testID={gesture === "sniff" ? "momo-sniff" : "momo-nose"}
      source={NOSE}
      fadeDuration={0}
      onLoad={() => onLoad("nose")}
      style={[
        styles.fill,
        {
          transformOrigin: ORIGIN,
          transform: [
            { translateY: move(0, (-2.2 * size) / 146) },
            { scaleX: move(1, 0.22) },
            { scaleY: move(1, 0.1) },
          ],
        },
      ]}
    />
  );
}

/** Hapşırınca savrulan zerreler: gidiş yönü (tuval birimi) ve yarıçap. */
const PUFFS = [
  { x: -44, y: 6, r: 3 },
  { x: -29, y: 22, r: 3.9 },
  { x: -7, y: 27, r: 3 },
  { x: 9, y: 26, r: 3.6 },
  { x: 31, y: 21, r: 3 },
  { x: 45, y: 5, r: 3.8 },
];

export function MomoSneeze({ at, size }: { at: Animated.Value; size: number }) {
  const unit = size / 146;
  const fly = (to: number) =>
    at.interpolate({
      inputRange: [0, SNEEZE, SNEEZE + 0.02, SNEEZE + 0.07, 1],
      outputRange: [0, 0, to * 0.7, to, to].map((v) => v * unit),
    });
  return (
    <View style={styles.fill} testID="momo-puffs">
      {PUFFS.map(({ x, y, r }) => (
        <Animated.View
          key={x}
          style={[
            styles.puff,
            {
              left: (MIDDLE.x - r) * unit,
              // Ağzın hizası.
              top: (MIDDLE.y + 10 - r) * unit,
              width: 2 * r * unit,
              height: 2 * r * unit,
              borderRadius: r * unit,
              opacity: at.interpolate({
                inputRange: [0, SNEEZE - 0.001, SNEEZE, SNEEZE + 0.05, SNEEZE + 0.08, 1],
                outputRange: [0, 0, 1, 1, 0, 0],
              }),
              transform: [{ translateX: fly(x) }, { translateY: fly(y) }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  puff: { position: "absolute", backgroundColor: "#F4FBFF", borderWidth: 0.5, borderColor: "#7FA9C6" },
});
