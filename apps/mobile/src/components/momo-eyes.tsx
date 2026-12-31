import { Animated, Image, type ImageSourcePropType, StyleSheet } from "react-native";

import { FLIGHT, gaze } from "@/lib/momo-flight";
import { type MomoGesture, type Track } from "@/lib/momo-gesture";
import { NAP_LOOK } from "@/lib/momo-nap";

const WHITES: ImageSourcePropType = require("@/assets/images/momo/eyes.png");
const PUPIL: ImageSourcePropType = require("@/assets/images/momo/pupil.png");

const PUSH_AT = [0, 0.1, 0.4, 0.56, 0.68, 0.76, 0.84, 0.9, 1];
/** Jestte baktığı yer (tuval birimi, scripts/momo-kedi.mjs): kelebek, düşen kutu (momo-popcorn.tsx) ; tırmalarken ekrana, yani düz bakar. */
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
  // Gittiği yana, sonunda düşen kutuya.
  box: NAP_LOOK,
  // Tırmalarken gözleri bir patisinden öbürüne ağır ağır kayar; her çekişi kovalamaz.
  scratch: {
    x: [
      [0, 0.28, 0.45, 0.58, 0.75, 1],
      [-80, -80, 80, 80, -80, -80],
    ],
    y: [
      [0, 0.28, 0.45, 0.58, 0.75, 1],
      [-35, -35, -35, -35, -35, -35],
    ],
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
