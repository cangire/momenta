import { Animated, Image, type ImageSourcePropType, StyleSheet } from "react-native";

import { FLIGHT, gaze } from "@/lib/momo-flight";
import { type MomoGesture, type Track } from "@/lib/momo-gesture";
import { SWIPES } from "@/lib/momo-stand";

const WHITES: ImageSourcePropType = require("@/assets/images/momo/eyes.png");
const PUPIL: ImageSourcePropType = require("@/assets/images/momo/pupil.png");

const NAP_AT = [0, 0.024, 0.027, 0.085, 0.102, 0.254, 0.255, 0.735, 0.78, 0.9, 0.92, 0.96, 1];
/** Tırmalarken o an çeken patisine bakar. */
const SWIPE_AT = [0, 0.1, ...SWIPES.flatMap((w) => [w.from, w.to]), 0.85, 1];
const PUSH_AT = [0, 0.1, 0.4, 0.56, 0.68, 0.76, 0.84, 0.9, 1];
/** Jestte baktığı yer (tuval birimi, scripts/momo-kedi.mjs): kelebek, düşen kutu (momo-popcorn.tsx) ya da kendi patisi. */
export const LOOKS: Partial<Record<MomoGesture, { x: Track; y: Track }>> = {
  chase: FLIGHT,
  push: {
    x: [PUSH_AT, [-60, -60, -66, -77, -80, -95, -98, -98, -98]],
    y: [PUSH_AT, [-20, -20, -20, -20, -20, 40, 120, 120, 120]],
  },
  // Kokunun geldiği yana.
  sniff: {
    x: [
      [0, 0.12, 0.42, 0.54, 0.84, 1],
      [-110, -110, -110, 110, 110, 110],
    ],
    y: [
      [0, 0.12, 0.42, 0.54, 0.84, 1],
      [-110, -110, -110, -60, -60, -60],
    ],
  },
  // Yanına gelen kutuya bakar, sonunda düşüşünü izler. Zamanlar: lib/momo-nap.ts.
  box: {
    x: [NAP_AT, [-110, -110, 110, 110, -110, -110, 0, 0, -95, -95, -110, -115, -115]],
    y: [NAP_AT, [-30, -30, -40, -40, -40, -40, -77, -77, -20, -20, -10, 120, 120]],
  },
  // Küsünce yüzüne bakmaz.
  sulk: {
    x: [
      [0, 1],
      [150, 150],
    ],
    y: [
      [0, 1],
      [-95, -95],
    ],
  },
  scratch: {
    x: [SWIPE_AT, [0, 0, ...SWIPES.flatMap((w) => Array(2).fill(w.other ? -w.x : w.x)), 0, 0]],
    y: [SWIPE_AT, [-77, -77, ...SWIPES.flatMap((w) => [w.top, w.bottom]), -77, -77]],
  },
};
/** Göz bebeği resmi sol gözde çizili; sağ göz için 34 birim kayar. */
const EYES = [-17, 17];

interface Props {
  gesture: MomoGesture | null;
  at: Animated.Value;
  size: number;
  onLoad: (part: string) => void;
}

/** Momo'nun açık gözleri: her zaman aynı göz, yalnızca göz bebekleri oynar. Bakacak bir şey yoksa düz bakar. */
export function MomoEyes({ gesture, at, size, onLoad }: Props) {
  const path = gesture ? LOOKS[gesture] : undefined;
  return (
    <>
      <Image source={WHITES} fadeDuration={0} onLoad={() => onLoad("eyes")} style={styles.layer} />
      {EYES.map((eye) => {
        const shift = eye + 17;
        const look = path && gaze(eye, path);
        const move = ([inputRange, value]: Track, start = 0) =>
          at.interpolate({ inputRange, outputRange: value.map((v) => ((v + start) * size) / 146) });
        return (
          <Animated.Image
            key={eye}
            testID="momo-pupil"
            source={PUPIL}
            fadeDuration={0}
            onLoad={() => onLoad(`pupil${eye}`)}
            style={[
              styles.layer,
              {
                transform: look
                  ? [{ translateX: move(look.x, shift) }, { translateY: move(look.y) }]
                  : [{ translateX: (shift * size) / 146 }, { translateY: 0 }],
              },
            ]}
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
});
