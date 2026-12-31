import { Animated, Image, type ImageSourcePropType, StyleSheet } from "react-native";

import { UPRIGHT } from "@/lib/momo-stand";

const HIND: ImageSourcePropType = require("@/assets/images/momo/hind.png");
const BODY: ImageSourcePropType = require("@/assets/images/momo/upright.png");
export const STAND_IMAGES = [HIND, BODY];

const shown = (at: Animated.Value) => ({
  opacity: at.interpolate({ inputRange: UPRIGHT[0], outputRange: UPRIGHT[1] }),
});

/** Doğrulunca yerde kalan arka bacaklar: gövdenin arkasındadır, o yükselince görünür. */
export function HindLegs({ at }: { at: Animated.Value }) {
  return (
    <Animated.View testID="momo-hind" style={[StyleSheet.absoluteFill, shown(at)]}>
      <Image source={HIND} fadeDuration={0} style={styles.fill} />
    </Animated.View>
  );
}

/** Ayakta duran gövde: altı yuvarlaktır. */
export function UprightBody({ at }: { at: Animated.Value }) {
  return <Animated.Image source={BODY} fadeDuration={0} style={[styles.fill, shown(at)]} />;
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
});
