import { Animated, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { GestureImage } from "@/components/gesture-image";
import { CUSHION_IMAGE, MomoCushion } from "@/components/momo-cushion";
import type { MomoGesture, Track } from "@/lib/momo-gesture";
import { BALL, BALL_SHOWN, RADIUS, THREAD } from "@/lib/momo-yarn";

const YARN: ImageSourcePropType = require("@/assets/images/momo/yarn.png");
const STRING: ImageSourcePropType = require("@/assets/images/momo/yarn-thread.png");
export const TOY_IMAGES = [CUSHION_IMAGE, YARN, STRING];

/** Oynadığı yün yumağı ve arkasında açılan ipi. */
export function MomoYarn({ at, size }: { at: Animated.Value; size: number }) {
  const move = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  const unit = size / 146;
  return (
    <>
      {/* Pencere yumakla gider, içindeki ip yerinde kalır: yumak ilerledikçe açılır, geri gelince sarılır. */}
      <View style={[styles.layer, { left: -size / 2 }]}>
        <Animated.View style={[styles.layer, styles.window, { transform: [{ translateX: move(BALL.x, unit) }] }]}>
          <Animated.View style={[styles.layer, { transform: [{ translateX: move(BALL.x, -unit) }] }]}>
            <GestureImage
              testID="momo-yarn-thread"
              source={STRING}
              style={[styles.layer, { left: size / 2 - (THREAD / 2) * unit }]}
            />
          </Animated.View>
        </Animated.View>
      </View>
      <GestureImage
        testID="momo-yarn-ball"
        source={YARN}
        style={[
          styles.layer,
          {
            opacity: move(BALL_SHOWN),
            transformOrigin: BALL_ORIGIN,
            transform: [
              { translateX: move(BALL.x, unit) },
              { translateY: move(BALL.y, unit) },
              {
                rotate: at.interpolate({
                  inputRange: BALL.turn[0],
                  outputRange: BALL.turn[1].map((d) => `${d}deg`),
                }),
              },
            ],
          },
        ]}
      />
    </>
  );
}

/** Gövdesiyle patilerinin arasında duran oyuncaklar: minder ve yumak. */
export function MomoToy({ gesture, at, size }: { gesture: MomoGesture | null; at: Animated.Value; size: number }) {
  if (gesture === "knead") return <MomoCushion at={at} size={size} />;
  return gesture === "yarn" ? <MomoYarn at={at} size={size} /> : null;
}

/** Yumak tuvalin ortasında durur (scripts/momo-kedi.mjs). */
const BALL_ORIGIN = ["50%", `${((142 - RADIUS) / 146) * 100}%`, 0];
const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  window: { overflow: "hidden" },
});
