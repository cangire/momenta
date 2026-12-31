import { Animated, type ImageSourcePropType, StyleSheet } from "react-native";

import type { Track } from "@/lib/momo-gesture";
import { CUSHION, PERCH } from "@/lib/momo-knead";

export const CUSHION_IMAGE: ImageSourcePropType = require("@/assets/images/momo/cushion.png");

/** Yoğurduğu minder: gövdenin önünde, patilerin ardında. Momo ile yükselmez, yerde kalır. */
export function MomoCushion({ at, size }: { at: Animated.Value; size: number }) {
  const move = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  return (
    <Animated.Image
      testID="momo-cushion"
      source={CUSHION_IMAGE}
      fadeDuration={0}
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
    />
  );
}

const styles = StyleSheet.create({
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
