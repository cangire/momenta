import { useEffect, useState } from "react";
import { Animated, Easing, Image, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { DenizEars } from "@/components/deniz-ears";
import { DenizPopcorn } from "@/components/deniz-popcorn";
import { DenizTail } from "@/components/deniz-tail";
import type { DenizMood } from "@/lib/deniz";
import { LOOP_NATIVE, MOVES, smooth, type Track, useDenizGesture, type DenizGesture } from "@/lib/deniz-gesture";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

const BODY: ImageSourcePropType = require("@/assets/images/deniz/body.png");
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
const LICK: ImageSourcePropType = require("@/assets/images/deniz/head-lick.png");
const PAW: ImageSourcePropType = require("@/assets/images/deniz/paw.png");
const MARKS: ImageSourcePropType = require("@/assets/images/deniz/marks.png");
/** Omuz (-25,-32) ve boyun (0,-46). */
const PAW_ORIGIN = ["32.9%", "75.3%", 0];
const HEAD_ORIGIN = ["50%", "65.8%", 0];

interface Props {
  size: number;
  mood?: DenizMood;
  /** Destekçinin teması: bere, çiçek, gözlük, yaprak ya da yılbaşı şapkası. */
  season?: Season | null;
  /** Arada bir oynayacağı jestler; verilmezse yalnızca kuyruk ve göz. Uyurken oynamaz. */
  gestures?: DenizGesture[];
}

/**
 * Deniz: hepsi aynı tuvaldeki katmanlar. Kuyruk kıvrılır, kulaklar seğirir, gözler kırpılır, sevinince zıplar, arada bir jest yapar. "Hareketi Azalt" açıksa
 * durur. Süs sayılır, ekran okuyucu atlar; adı ve işi üstünde durduğu düğmede yazar.
 */
export function DenizCat({ size, mood = "idle", season = null, gestures }: Props) {
  const still = useReducedMotion();
  const { gesture, at } = useDenizGesture(mood === "sleep" ? undefined : gestures);
  const [blink] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still) return;
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: LOOP_NATIVE });
    const runs: Animated.CompositeAnimation[] = [];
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
      [blink, hop].forEach((v) => v.setValue(0));
    };
  }, [still, mood, blink, hop]);

  const translateY = hop.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.09] });
  const turn = (moves: Track) => {
    const [inputRange, degrees] = smooth(moves);
    return { rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }) };
  };
  const track = (inputRange: number[], outputRange: number[]) => at.interpolate({ inputRange, outputRange });
  return (
    <Animated.View
      style={{ width: size, height: size, transform: [{ translateY }] }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`deniz-${mood}`}
    >
      {gesture === "push" ? <DenizPopcorn at={at} size={size} /> : null}
      {/* Kutuyu çubuğun yakın kenarına, sağa iter: jest boyunca o yana döner. */}
      <Animated.View
        style={[
          styles.layer,
          gesture === "push" && { transform: [{ scaleX: track([0, 0.035, 0.965, 1], [1, -1, -1, 1]) }] },
        ]}
      >
        <DenizTail size={size} mood={mood} still={still} />
        <Image source={BODY} style={styles.layer} />
        {gesture === "scratch" ? (
          <Animated.Image
            source={MARKS}
            style={[styles.layer, { opacity: track([0, 0.26, 0.34, 0.8, 1], [0, 0, 0.8, 0.8, 0]) }]}
          />
        ) : null}
        <Animated.View
          style={[styles.layer, gesture && { transformOrigin: HEAD_ORIGIN, transform: [turn(MOVES[gesture].head)] }]}
        >
          <DenizEars mood={mood} still={still} />
          <Image source={gesture === "lick" ? LICK : HEADS[mood]} style={styles.layer} />
          {mood === "idle" && gesture !== "lick" ? (
            <Animated.Image source={HEADS.sleep} style={[styles.layer, { opacity: blink }]} />
          ) : null}
          {season ? (
            <View style={styles.layer} testID={`deniz-hat-${season}`}>
              <Image source={HATS[season]} style={styles.layer} />
            </View>
          ) : null}
        </Animated.View>
        {gesture ? (
          <Animated.Image
            testID={`deniz-${gesture}`}
            source={PAW}
            style={[
              styles.layer,
              {
                transformOrigin: PAW_ORIGIN,
                opacity: track([0, 0.05, 0.95, 1], [0, 1, 1, 0]),
                transform: [turn(MOVES[gesture].paw)],
              },
            ]}
          />
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } });
