import { Animated, type ImageSourcePropType, StyleSheet } from "react-native";

import { GestureImage } from "@/components/gesture-image";
import { FLAP, FLIGHT } from "@/lib/momo-flight";
import { smooth, type Track } from "@/lib/momo-gesture";

const BUTTERFLY: ImageSourcePropType = require("@/assets/images/momo/butterfly.png");
const X = smooth(FLIGHT.x);
const Y = smooth(FLIGHT.y);

/** Momo'nun kovaladığı kelebek; `at` jestin 0 → 1 ilerleyişi. Resim tuvalin ortasında (0,-69) çizili. */
export function MomoButterfly({ at, size }: { at: Animated.Value; size: number }) {
  const move = ([inputRange, value]: Track, middle: number) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => ((v - middle) / 146) * size) });
  return (
    <Animated.View
      testID="momo-butterfly"
      style={[
        styles.fill,
        {
          opacity: at.interpolate({ inputRange: [0, 0.06, 0.94, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateX: move(X, 0) }, { translateY: move(Y, -69) }, { rotate: "-10deg" }],
        },
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          { transform: [{ scaleX: at.interpolate({ inputRange: FLAP[0], outputRange: FLAP[1] }) }] },
        ]}
      >
        <GestureImage source={BUTTERFLY} style={styles.fill} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
});
