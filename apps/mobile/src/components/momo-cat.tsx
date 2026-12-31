import { useEffect, useState } from "react";
import { Animated, Easing, Image, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { MomoArm } from "@/components/momo-arm";
import { MomoButterfly } from "@/components/momo-butterfly";
import { MomoEars } from "@/components/momo-ears";
import { MomoPopcorn } from "@/components/momo-popcorn";
import { MomoTail } from "@/components/momo-tail";
import type { MomoMood } from "@/lib/momo";
import { hatFits, type MomoGear } from "@/lib/momo-gear";
import {
  gaze,
  LOOP_NATIVE,
  type MomoGesture,
  MOVES,
  SLEEP_GESTURES,
  smooth,
  type Track,
  useMomoGesture,
} from "@/lib/momo-gesture";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

const BODY: ImageSourcePropType = require("@/assets/images/momo/body.png");
const HEADS: Record<MomoMood, ImageSourcePropType> = {
  idle: require("@/assets/images/momo/head-open.png"),
  happy: require("@/assets/images/momo/head-happy.png"),
  sleep: require("@/assets/images/momo/head-closed.png"),
};
const HATS: Record<Season, ImageSourcePropType> = {
  winter: require("@/assets/images/momo/hat-winter.png"),
  spring: require("@/assets/images/momo/hat-spring.png"),
  summer: require("@/assets/images/momo/hat-summer.png"),
  autumn: require("@/assets/images/momo/hat-autumn.png"),
  newyear: require("@/assets/images/momo/hat-newyear.png"),
};
const GEAR: Record<MomoGear, ImageSourcePropType> = {
  cinema: require("@/assets/images/momo/gear-cinema.png"),
  reading: require("@/assets/images/momo/gear-reading.png"),
  headphones: require("@/assets/images/momo/gear-headphones.png"),
};
const YAWN: ImageSourcePropType = require("@/assets/images/momo/head-yawn.png");
const MOUTH: ImageSourcePropType = require("@/assets/images/momo/yawn.png");
const BLANK: ImageSourcePropType = require("@/assets/images/momo/head-blank.png");
const EYES: ImageSourcePropType = require("@/assets/images/momo/eyes.png");
const LICK: ImageSourcePropType = require("@/assets/images/momo/head-lick.png");
const PAW: ImageSourcePropType = require("@/assets/images/momo/paw.png");
const MARKS: ImageSourcePropType = require("@/assets/images/momo/marks.png");
/** Omuz (-25,-32) ve boyun (0,-46). */
const PAW_ORIGIN = ["32.9%", "75.3%", 0];
const HEAD_ORIGIN = ["50%", "65.8%", 0];
/** Esneyen ağzın üst kenarı (0,-62): oradan aşağı açılır. */
const MOUTH_ORIGIN = ["50%", "54.8%", 0];
const GAZE = gaze();
const REST: Track = [
  [0, 1],
  [1, 1],
];
const OPENING = [0, 0.12, 0.36, 0.62, 0.78, 1];
const MOUTH_X = smooth([OPENING, [0.5, 0.5, 1, 1, 0.5, 0.5]]);
const MOUTH_Y = smooth([OPENING, [0.1, 0.1, 1, 1, 0.1, 0.1]]);
/** Oturduğu yer (0,0): beden buradan eğilir. */
const GROUND_ORIGIN = ["50%", "97.3%", 0];

interface Props {
  size: number;
  mood?: MomoMood;
  /** Destekçinin teması: bere, çiçek, gözlük, yaprak ya da yılbaşı şapkası. */
  season?: Season | null;
  /** Bitirdiği şeye göre taktığı gözlük ya da kulaklık. */
  gear?: MomoGear | null;
  /** Aynalı oturur: patisi ve ittiği kutu sağda, kuyruğu solda (ana sayfada çubuğun yakın kenarı sağda). */
  mirror?: boolean;
  /** Arada bir oynayacağı jestler; verilmezse yalnızca kuyruk ve göz. Uyurken yalnızca esner. */
  gestures?: MomoGesture[];
}

/**
 * Momo: hepsi aynı tuvaldeki katmanlar. Kuyruk kıvrılır, kulaklar seğirir, gözler kırpılır, sevinince zıplar, arada bir jest yapar. "Hareketi Azalt" açıksa
 * durur. Süs sayılır, ekran okuyucu atlar; adı ve işi üstünde durduğu düğmede yazar.
 */
export function MomoCat({ size, mood = "idle", season = null, gear = null, mirror = false, gestures }: Props) {
  const still = useReducedMotion();
  const { gesture, at } = useMomoGesture(gestures && mood === "sleep" ? SLEEP_GESTURES : gestures);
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

  const paw = gesture && MOVES[gesture].paw;
  const translateY = hop.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.09] });
  const turn = (moves: Track) => {
    const [inputRange, degrees] = smooth(moves);
    return { rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }) };
  };
  const plain = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  const track = (inputRange: number[], outputRange: number[]) => at.interpolate({ inputRange, outputRange });
  return (
    <Animated.View
      style={{ width: size, height: size, transform: [{ translateY }] }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`momo-${mood}`}
    >
      <View style={[styles.layer, mirror && styles.mirror]}>
        {gesture === "push" ? <MomoPopcorn at={at} size={size} /> : null}
        {gesture === "push" || gesture === "chase" ? <MomoArm gesture={gesture} at={at} size={size} /> : null}
        <Animated.View
          style={[
            styles.layer,
            gesture && {
              transformOrigin: GROUND_ORIGIN,
              transform: [turn(MOVES[gesture].body), { scaleY: plain(smooth(MOVES[gesture].stretch ?? REST)) }],
            },
          ]}
        >
          <MomoTail size={size} mood={mood} still={still} />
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
            <MomoEars mood={mood} still={still} />
            <Image source={HEADS[mood]} style={styles.layer} />
            {gesture === "lick" ? (
              <Animated.Image
                source={LICK}
                style={[styles.layer, { opacity: track([0, 0.09, 0.14, 0.76, 0.84, 1], [0, 0, 1, 1, 0, 0]) }]}
              />
            ) : null}
            {gesture === "yawn" ? (
              <Animated.View
                style={[styles.layer, { opacity: track([0, 0.08, 0.16, 0.74, 0.84, 1], [0, 0, 1, 1, 0, 0]) }]}
              >
                <Image source={YAWN} style={styles.layer} />
                <Animated.Image
                  source={MOUTH}
                  style={[
                    styles.layer,
                    {
                      transformOrigin: MOUTH_ORIGIN,
                      transform: [{ scaleX: plain(MOUTH_X) }, { scaleY: plain(MOUTH_Y) }],
                    },
                  ]}
                />
              </Animated.View>
            ) : null}
            {gesture === "chase" && mood === "idle" ? (
              <>
                <Image source={BLANK} style={styles.layer} />
                <Animated.Image
                  source={EYES}
                  style={[
                    styles.layer,
                    {
                      transform: [{ translateX: plain(GAZE.x, size / 146) }, { translateY: plain(GAZE.y, size / 146) }],
                    },
                  ]}
                />
              </>
            ) : null}
            {mood === "idle" && gesture !== "lick" && gesture !== "yawn" ? (
              <Animated.Image source={HEADS.sleep} style={[styles.layer, { opacity: blink }]} />
            ) : null}
            {season && hatFits(season, gear) ? (
              <View style={styles.layer} testID={`momo-hat-${season}`}>
                <Image source={HATS[season]} style={styles.layer} />
              </View>
            ) : null}
            {gear ? (
              <View style={styles.layer} testID={`momo-gear-${gear}`}>
                <Image source={GEAR[gear]} style={styles.layer} />
              </View>
            ) : null}
          </Animated.View>
          {gesture && paw ? (
            <Animated.Image
              testID={`momo-${gesture}`}
              source={PAW}
              style={[
                styles.layer,
                {
                  transformOrigin: PAW_ORIGIN,
                  opacity: track([0, 0.07, 0.88, 1], [0, 1, 1, 0]),
                  transform: [turn(paw)],
                },
              ]}
            />
          ) : null}
        </Animated.View>
        {gesture === "chase" ? <MomoButterfly at={at} size={size} /> : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  mirror: { transform: [{ scaleX: -1 }] },
});
