import { Animated, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { GestureImage } from "@/components/gesture-image";
import type { Track } from "@/lib/momo-gesture";
import { claws, CUSHION, PERCH, pricks } from "@/lib/momo-knead";

export const CUSHION_IMAGE: ImageSourcePropType = require("@/assets/images/momo/cushion.png");

/** Yoğurduğu minder: gövdenin önünde, patilerin ardında. Momo ile yükselmez, yerde kalır. */
export function MomoCushion({ at, size }: { at: Animated.Value; size: number }) {
  const move = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  const unit = size / 146;
  return (
    <Animated.View
      testID="momo-cushion"
      style={[
        styles.fill,
        {
          opacity: move(CUSHION.shown),
          transform: [
            { translateY: move(PERCH, -size / 146) },
            {
              rotate: at.interpolate({
                inputRange: CUSHION.tilt[0],
                outputRange: CUSHION.tilt[1].map((d) => `${d}deg`),
              }),
            },
            { scaleX: move(CUSHION.wide) },
            { scaleY: move(CUSHION.tall) },
          ],
        },
      ]}
    >
      <GestureImage source={CUSHION_IMAGE} style={styles.layer} />
      {[false, true].map((other) => (
        <Animated.View key={`${other}`} testID="momo-pricks" style={[styles.layer, { opacity: move(pricks(other)) }]}>
          {[-5, 0, 5].map((dx) => (
            <View
              key={dx}
              style={{
                position: "absolute",
                left: ((other ? 17 : -17) + dx + 73 - 0.9) * unit,
                top: (142 - 12.5 + (dx ? 0 : 1.5)) * unit,
                width: 1.8 * unit,
                height: 5 * unit,
                borderRadius: unit,
                backgroundColor: "#4A3BA8",
              }}
            />
          ))}
        </Animated.View>
      ))}
    </Animated.View>
  );
}

/** Tırnak uçları (momo-arm.tsx ölçüsünde, dört kat büyük): patinin ucunun ardından çıkar; `left`, `top` patinin ortası. */
export function KneadClaws({
  at,
  other,
  left,
  top,
}: {
  at: Animated.Value;
  other: boolean;
  left: number;
  top: number;
}) {
  const [inputRange, out] = claws(other);
  return (
    <View testID="momo-claws" style={{ position: "absolute", left, top }}>
      {[-30, 0, 30].map((angle) => (
        <Animated.View
          key={angle}
          style={[
            styles.claw,
            {
              transform: [
                { rotate: `${angle}deg` },
                { translateX: at.interpolate({ inputRange, outputRange: out.map((v) => 14 + v * 20) }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  claw: {
    position: "absolute",
    left: -15,
    top: -7,
    width: 30,
    height: 14,
    borderRadius: 7,
    borderWidth: 4,
    borderColor: "#4A2A0C",
    backgroundColor: "#FFFFFF",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    width: "100%",
    height: "100%",
    // Yerden kabarır.
    transformOrigin: ["50%", "97.3%", 0],
  },
});
