import type { ReactNode } from "react";
import { Animated, type ImageSourcePropType, StyleSheet } from "react-native";

import { GestureImage } from "@/components/gesture-image";
import { gaze } from "@/lib/momo-flight";
import type { MomoGear } from "@/lib/momo-gear";
import type { Track } from "@/lib/momo-gesture";
import { NAP_HEAD, NAP_LOOK } from "@/lib/momo-nap";
import { BITES } from "@/lib/momo-plan";
import { SHIFT, shiftAt, SIDE, TURN } from "@/lib/momo-side";
import type { Season } from "@/lib/supporter-theme";

const RIM: ImageSourcePropType = require("@/assets/images/momo/turn-rim.png");
const SKULL: ImageSourcePropType = require("@/assets/images/momo/turn-skull.png");
const MARKS: ImageSourcePropType = require("@/assets/images/momo/turn-marks.png");
const MUZZLE: ImageSourcePropType = require("@/assets/images/momo/turn-muzzle.png");
const EYE: ImageSourcePropType = require("@/assets/images/momo/turn-eye.png");
const BITE: ImageSourcePropType = require("@/assets/images/momo/turn-bite.png");
const PUPIL: ImageSourcePropType = require("@/assets/images/momo/pupil.png");
const NOSE: ImageSourcePropType = require("@/assets/images/momo/nose.png");
const EARS: [ImageSourcePropType, ImageSourcePropType] = [
  require("@/assets/images/momo/ear-left.png"),
  require("@/assets/images/momo/ear-right.png"),
];
const WHISKERS: [ImageSourcePropType, ImageSourcePropType] = [
  require("@/assets/images/momo/whiskers-left.png"),
  require("@/assets/images/momo/whiskers-right.png"),
];
/** Jest başlayınca geç gelmesin diye baştan yüklenenler (momo-cat.tsx). */
export const SIDE_IMAGES = [RIM, SKULL, MARKS, MUZZLE, EYE, BITE];
/** Başın ortası (0,-78). */
const MIDDLE = ["50%", "43.8%", 0];

interface PartProps {
  at: Animated.Value;
  size: number;
  /** Dönünce gittiği yer. */
  to: { x: number; wide: number };
  /** Yüzün karşı yanındaki eşi: öbür yana dönerken onun yerine geçer. */
  twin?: { x: number; wide: number };
  /** Çizildiği yerin ortası: oradan daralır. */
  middle?: number;
  /** Çizildiği yerden önden durduğu yere. */
  from?: number;
  children: ReactNode;
}
/** Yüzün bir parçası: baş döndükçe gittiği yana kayar. */
function Part({ at, size, to, twin, middle = 0, from = 0, children }: PartProps) {
  const [inputRange, turn] = TURN;
  return (
    <Animated.View
      style={[
        styles.fill,
        {
          transformOrigin: [`${((middle + 73) / 146) * 100}%`, "50%", 0],
          transform: [
            {
              translateX: at.interpolate({
                inputRange,
                outputRange: turn.map((v) => ((from + shiftAt(v, to, twin).x) * size) / 146),
              }),
            },
            { scaleX: at.interpolate({ inputRange, outputRange: turn.map((v) => shiftAt(v, to, twin).wide) }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

interface Props {
  at: Animated.Value;
  size: number;
  hat: Season | null;
  gear: MomoGear | null;
  hatImage: ImageSourcePropType | null;
  gearImage: ImageSourcePropType | null;
}

/** Momo'nun dönen başı: önden yüzüyle aynı parçalar, yürürken gittiği yana kayar; kutuyu ağzıyla tutarken ona bakar. */
export function MomoSide({ at, size, hat, gear, hatImage, gearImage }: Props) {
  const part = { at, size };
  const picture = (source: ImageSourcePropType) => <GestureImage source={source} style={styles.fill} />;
  const glasses = gear && gear !== "headphones" ? gearImage : hat === "summer" ? hatImage : null;
  return (
    <Animated.View
      testID="momo-side"
      style={[styles.fill, { opacity: at.interpolate({ inputRange: SIDE[0], outputRange: SIDE[1] }) }]}
    >
      <Part {...part} to={SHIFT.farEar} twin={SHIFT.nearEar} middle={-27}>
        {picture(EARS[0])}
      </Part>
      <Part {...part} to={SHIFT.nearEar} twin={SHIFT.farEar} middle={27}>
        {picture(EARS[1])}
      </Part>
      {/* Ağzının çevresi başın ardındadır: dönünce yalnızca yandan taşan kısmı görünür. */}
      <Part {...part} to={SHIFT.muzzle}>
        {picture(RIM)}
      </Part>
      {picture(SKULL)}
      <Part {...part} to={SHIFT.brow}>
        {picture(MARKS)}
      </Part>
      {gear === "headphones" && gearImage ? picture(gearImage) : null}
      <Part {...part} to={SHIFT.muzzle}>
        {picture(MUZZLE)}
      </Part>
      {/* Bıyıklar ağzının yanından çıkar, onunla birlikte kayar. */}
      <Part {...part} to={SHIFT.farWhisker} twin={SHIFT.nearWhisker} middle={-13}>
        {picture(WHISKERS[0])}
      </Part>
      <Part {...part} to={SHIFT.nearWhisker} twin={SHIFT.farWhisker} middle={13}>
        {picture(WHISKERS[1])}
      </Part>
      {/* Göz resmi sol gözün yerindedir; öbürü 34 birim kayar (momo-eyes.tsx). */}
      {([-17, 17] as const).map((eye) => {
        const look = gaze(eye, NAP_LOOK);
        const move = ([inputRange, value]: Track) =>
          at.interpolate({ inputRange, outputRange: value.map((v) => (v * size) / 146) });
        return (
          <Part
            key={eye}
            {...part}
            to={eye < 0 ? SHIFT.farEye : SHIFT.nearEye}
            twin={eye < 0 ? SHIFT.nearEye : SHIFT.farEye}
            middle={-17}
            from={eye + 17}
          >
            {picture(EYE)}
            <GestureImage
              source={PUPIL}
              style={[styles.fill, { transform: [{ translateX: move(look.x) }, { translateY: move(look.y) }] }]}
            />
          </Part>
        );
      })}
      {glasses ? (
        <Part {...part} to={SHIFT.glasses}>
          {picture(glasses)}
        </Part>
      ) : null}
      <Part {...part} to={SHIFT.nose}>
        {picture(NOSE)}
      </Part>
      {hatImage && hat !== "summer" ? (
        <Part {...part} to={SHIFT.hat}>
          {picture(hatImage)}
        </Part>
      ) : null}
    </Animated.View>
  );
}

/** Kutuyu dişlerken üst dudağı ve burnu: kutunun kenarının önündedir, başıyla birlikte gider (momo-cat.tsx, pose). */
export function MomoBite({ at, size }: { at: Animated.Value; size: number }) {
  const move = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  const [inputRange, tilt] = NAP_HEAD.tilt;
  return (
    <Animated.View
      testID="momo-bite"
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
    >
      <Part at={at} size={size} to={SHIFT.muzzle}>
        <GestureImage source={BITE} style={styles.fill} />
      </Part>
      <Part at={at} size={size} to={SHIFT.nose}>
        <GestureImage source={NOSE} style={styles.fill} />
      </Part>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } });
