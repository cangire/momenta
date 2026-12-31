import { Animated, type ImageSourcePropType, StyleSheet } from "react-native";

import { GestureImage } from "@/components/gesture-image";
import type { MomoGear } from "@/lib/momo-gear";
import type { Track } from "@/lib/momo-gesture";
import { NAP_HEAD } from "@/lib/momo-nap";
import { BITES } from "@/lib/momo-plan";
import { SIDE } from "@/lib/momo-side";
import type { Season } from "@/lib/supporter-theme";

const HEAD: ImageSourcePropType = require("@/assets/images/momo/side.png");
const BITE: ImageSourcePropType = require("@/assets/images/momo/side-bite.png");
/** Yüze takılanların yandan hâli; başa giyilenler iki yönde de aynı resimdir. */
const WORN: Partial<Record<Season | MomoGear, ImageSourcePropType>> = {
  summer: require("@/assets/images/momo/side-summer.png"),
  cinema: require("@/assets/images/momo/side-cinema.png"),
  reading: require("@/assets/images/momo/side-reading.png"),
  headphones: require("@/assets/images/momo/side-headphones.png"),
};
/** Jest başlayınca geç gelmesin diye baştan yüklenenler (momo-cat.tsx). */
export const SIDE_IMAGES = [HEAD, BITE];
/** Başın ortası (0,-78). */
const MIDDLE = ["50%", "43.8%", 0];

const mover =
  (at: Animated.Value) =>
  ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });

interface Props {
  at: Animated.Value;
  hat: Season | null;
  gear: MomoGear | null;
  /** Başa giyilenin önden resmi. */
  hatImage: ImageSourcePropType | null;
}

/** Momo'nun yandan başı: yürürken gittiği yöne bakar, kutuyu ağzıyla tutarken burnu ona dönüktür. */
export function MomoSide({ at, hat, gear, hatImage }: Props) {
  const move = mover(at);
  const worn = [hat && (WORN[hat] ?? hatImage), gear && WORN[gear]].filter((image) => !!image);
  return (
    <Animated.View
      testID="momo-side"
      style={[
        styles.fill,
        { opacity: move(SIDE.shown), transformOrigin: MIDDLE, transform: [{ scaleX: move(SIDE.wide) }] },
      ]}
    >
      {[HEAD, ...worn].map((source, i) => (
        <GestureImage key={i} source={source as ImageSourcePropType} style={styles.fill} />
      ))}
    </Animated.View>
  );
}

/** Kutuyu dişlerken üst çenesi: kutunun kenarının önündedir, başıyla birlikte gider (momo-cat.tsx, pose). */
export function MomoBite({ at, size }: { at: Animated.Value; size: number }) {
  const move = mover(at);
  const [inputRange, tilt] = NAP_HEAD.tilt;
  return (
    <GestureImage
      testID="momo-bite"
      source={BITE}
      style={[
        styles.fill,
        {
          opacity: move(BITES),
          transformOrigin: MIDDLE,
          transform: [
            { translateX: move(NAP_HEAD.x, size / 146) },
            { translateY: move(NAP_HEAD.y, size / 146) },
            { rotate: at.interpolate({ inputRange, outputRange: tilt.map((d) => `${d}deg`) }) },
          ],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({ fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } });
