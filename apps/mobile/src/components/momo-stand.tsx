import { Animated, Image, type ImageSourcePropType, StyleSheet } from "react-native";

import { smooth } from "@/lib/momo-gesture";
import { UPRIGHT } from "@/lib/momo-stand";
import { LEG_UP } from "@/lib/momo-wash";

const HIND: ImageSourcePropType = require("@/assets/images/momo/hind.png");
const BODY: ImageSourcePropType = require("@/assets/images/momo/upright.png");
const LEG: ImageSourcePropType = require("@/assets/images/momo/leg-up.png");
export const STAND_IMAGES = [HIND, BODY, LEG];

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

/** Karnını yalarken yana kaldırdığı arka bacak: gövdenin arkasından, kalçadan çıkar. */
export function RaisedLeg({ at }: { at: Animated.Value }) {
  const [inputRange, outputRange] = smooth(LEG_UP.grown);
  return (
    <Animated.Image
      testID="momo-leg-up"
      source={LEG}
      fadeDuration={0}
      style={[
        styles.fill,
        {
          opacity: at.interpolate({ inputRange: LEG_UP.shown[0], outputRange: LEG_UP.shown[1] }),
          transformOrigin: HIP,
          transform: [{ scale: at.interpolate({ inputRange, outputRange }) }],
        },
      ]}
    />
  );
}

/** Kalça (-20,-9). */
const HIP = ["36.3%", "91.1%", 0];
const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
});
