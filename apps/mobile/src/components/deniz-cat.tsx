import { useEffect, useState } from "react";
import { Animated, Easing, Image, type ImageSourcePropType, StyleSheet, View } from "react-native";

import type { DenizMood } from "@/lib/deniz";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

const BODY: ImageSourcePropType = require("@/assets/images/deniz/body.png");
const TAIL: ImageSourcePropType = require("@/assets/images/deniz/tail.png");
const HEADS: Record<DenizMood, ImageSourcePropType> = {
  idle: require("@/assets/images/deniz/head-open.png"),
  happy: require("@/assets/images/deniz/head-happy.png"),
  sleep: require("@/assets/images/deniz/head-closed.png"),
};
const HATS: Record<Season, ImageSourcePropType> = {
  winter: require("@/assets/images/deniz/hat-winter.png"),
  spring: require("@/assets/images/deniz/hat-spring.png"),
  summer: require("@/assets/images/deniz/hat-summer.png"),
  autumn: require("@/assets/images/deniz/hat-autumn.png"),
  newyear: require("@/assets/images/deniz/hat-newyear.png"),
};
/** Kuyruğun gövdeye bağlandığı yer (scripts/deniz-kedi.mjs tuvalinde 30,-17). */
const TAIL_ORIGIN = ["70.5%", "85.6%", 0];

interface Props {
  size: number;
  mood?: DenizMood;
  /** Destekçinin teması: bere, çiçek, gözlük, yaprak ya da yılbaşı şapkası. */
  season?: Season | null;
}

/**
 * Deniz: hepsi aynı tuvaldeki katmanlar. Kuyruk sallanır, gözler kırpılır, sevinince zıplar. "Hareketi Azalt" açıksa
 * durur. Süs sayılır, ekran okuyucu atlar; adı ve işi üstünde durduğu düğmede yazar.
 */
export function DenizCat({ size, mood = "idle", season = null }: Props) {
  const still = useReducedMotion();
  const [wag] = useState(() => new Animated.Value(0));
  const [blink] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still) return;
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const speed = mood === "happy" ? 320 : mood === "sleep" ? 2600 : 1300;
    const runs = [Animated.loop(Animated.sequence([to(wag, 1, speed), to(wag, 0, speed)]))];
    if (mood === "idle")
      runs.push(
        Animated.loop(
          Animated.sequence([Animated.delay(3600), to(blink, 1, 70), Animated.delay(60), to(blink, 0, 70)]),
        ),
      );
    if (mood === "happy")
      runs.push(Animated.loop(Animated.sequence([to(hop, 1, 170), to(hop, 0, 170)]), { iterations: 3 }));
    runs.forEach((r) => r.start());
    return () => {
      runs.forEach((r) => r.stop());
      [wag, blink, hop].forEach((v) => v.setValue(0));
    };
  }, [still, mood, wag, blink, hop]);

  const rotate = wag.interpolate({ inputRange: [0, 1], outputRange: ["-5deg", "9deg"] });
  const translateY = hop.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.09] });
  return (
    <Animated.View
      style={{ width: size, height: size, transform: [{ translateY }] }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`deniz-${mood}`}
    >
      <Animated.Image source={TAIL} style={[styles.layer, { transformOrigin: TAIL_ORIGIN, transform: [{ rotate }] }]} />
      <Image source={BODY} style={styles.layer} />
      <Image source={HEADS[mood]} style={styles.layer} />
      {mood === "idle" ? <Animated.Image source={HEADS.sleep} style={[styles.layer, { opacity: blink }]} /> : null}
      {season ? (
        <View style={styles.layer} testID={`deniz-hat-${season}`}>
          <Image source={HATS[season]} style={styles.layer} />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } });
