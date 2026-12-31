import { Animated, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { GestureImage } from "@/components/gesture-image";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import type { Track } from "@/lib/momo-gesture";
import { BOX_AT, CARTON, CURLED, DRAPED, LEAPS, NAP_HEAD, WALKS } from "@/lib/momo-nap";
import { BITES, NAP_SNORES } from "@/lib/momo-plan";

const BACK: ImageSourcePropType = require("@/assets/images/momo/box-back.png");
const FRONT: ImageSourcePropType = require("@/assets/images/momo/box-front.png");
const LEAP: ImageSourcePropType = require("@/assets/images/momo/leap.png");
const STEPS: ImageSourcePropType[] = [
  require("@/assets/images/momo/walk-1.png"),
  require("@/assets/images/momo/walk-2.png"),
];
const CURL: ImageSourcePropType = require("@/assets/images/momo/curl.png");
const DRAPE: ImageSourcePropType = require("@/assets/images/momo/drape.png");
const BITE: ImageSourcePropType = require("@/assets/images/momo/bite.png");
const LYING: ImageSourcePropType = require("@/assets/images/momo/lying.png");
/** Jest başlayınca geç gelmesin diye baştan yüklenenler (momo-cat.tsx). */
export const NAP_IMAGES = [BACK, FRONT, LEAP, CURL, DRAPE, BITE, ...STEPS];

/** Zemin (0,0), sıçrayan gövdenin ortası (0,-65) ve kenardan sarkanların kıvrıldığı yer (0,-25). */
const GROUND = ["50%", "97.3%", 0];
const MIDDLE = ["50%", "52.7%", 0];
/** Başın ortası (0,-78). */
const HEAD = ["50%", "43.8%", 0];
const RIM = ["50%", "80.1%", 0];

interface Props {
  at: Animated.Value;
  size: number;
}
const mover =
  (at: Animated.Value) =>
  ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });

function Carton({ at, size, source, testID }: Props & { source: ImageSourcePropType; testID: string }) {
  const move = mover(at);
  return (
    <GestureImage
      testID={testID}
      source={source}
      style={[
        styles.fill,
        {
          opacity: move(CARTON.shown),
          transformOrigin: GROUND,
          transform: [
            { translateX: move(CARTON.x, size / 146) },
            { translateY: move(CARTON.y, size / 146) },
            {
              rotate: at.interpolate({ inputRange: CARTON.tilt[0], outputRange: CARTON.tilt[1].map((d) => `${d}deg`) }),
            },
            { scaleY: move(CARTON.tall) },
          ],
        },
      ]}
    />
  );
}

/** Momo'nun başının arkasında kalanlar: kutunun arkası, yürüyen, sıçrayan ve kutuda kıvrılan gövdesi. */
export function NapBehind({ at, size }: Props) {
  const move = mover(at);
  const unit = size / 146;
  return (
    <>
      <Carton at={at} size={size} source={BACK} testID="momo-carton" />
      {WALKS.map(({ x, steps, side }, w) =>
        steps.map((shown, i) => (
          <GestureImage
            key={`${w}${i}`}
            source={STEPS[i]}
            style={[
              styles.fill,
              { opacity: move(shown), transform: [{ translateX: move(x, unit) }, { scaleX: side }] },
            ]}
          />
        )),
      )}
      {LEAPS.map(({ x, y, tilt, scale, shown, side }, i) => (
        <GestureImage
          key={i}
          source={LEAP}
          style={[
            styles.fill,
            {
              opacity: move(shown),
              transformOrigin: MIDDLE,
              transform: [
                { translateX: move(x, unit) },
                { translateY: move(y, unit) },
                { scale: move(scale) },
                { scaleX: side },
                { rotate: at.interpolate({ inputRange: tilt[0], outputRange: tilt[1].map((d) => `${d}deg`) }) },
              ],
            },
          ]}
        />
      ))}
      <GestureImage
        source={CURL}
        style={[
          styles.fill,
          {
            opacity: move(CURLED.shown),
            transformOrigin: GROUND,
            transform: [{ translateX: BOX_AT * unit }, { scaleX: 1.1 }, { scaleY: move(CURLED.tall) }],
          },
        ]}
      />
    </>
  );
}

/** Başın önünde kalanlar: kutunun önü, kenardan sarkan patisi ve kuyruğu, z'ler. */
export function NapFront({ at, size, mirror }: Props & { mirror: boolean }) {
  const move = mover(at);
  const unit = size / 146;
  return (
    <>
      <Carton at={at} size={size} source={FRONT} testID="momo-carton-front" />
      {/* Dişlerken dudağı kutunun kenarının önündedir; başıyla birlikte gider (momo-cat.tsx, pose). */}
      <GestureImage
        testID="momo-bite"
        source={BITE}
        style={[
          styles.fill,
          {
            opacity: move(BITES),
            transformOrigin: HEAD,
            transform: [
              { translateX: move(NAP_HEAD.x, unit) },
              { translateY: move(NAP_HEAD.y, unit) },
              {
                rotate: at.interpolate({
                  inputRange: NAP_HEAD.tilt[0],
                  outputRange: NAP_HEAD.tilt[1].map((d) => `${d}deg`),
                }),
              },
            ],
          },
        ]}
      />
      <GestureImage
        testID="momo-drape"
        source={DRAPE}
        style={[
          styles.fill,
          {
            opacity: move([DRAPED[0], DRAPED[1].map((v) => Math.min(1, v * 4))]),
            transformOrigin: RIM,
            transform: [{ translateX: BOX_AT * unit }, { translateY: -8 * unit }, { scaleY: move(DRAPED) }],
          },
        ]}
      />
      <Snores at={at} size={size} mirror={mirror} from={NAP_SNORES} x={BOX_AT + 18} y={-86} />
    </>
  );
}

/** Gece kıvrılıp yattığı gövde; soluk alırken hafifçe yükselir. Oturan gövde alçalınca yerini alır (`lie` 0 → 1). */
export function LyingBody({
  lie,
  breath,
  onLoad,
}: {
  lie: Animated.Value;
  breath: Animated.Value;
  onLoad: () => void;
}) {
  return (
    <Animated.View
      testID="momo-lying"
      style={[
        styles.fill,
        {
          opacity: lie.interpolate({ inputRange: [0, 0.499, 0.5, 1], outputRange: [0, 0, 1, 1] }),
          transformOrigin: GROUND,
          transform: [{ scaleY: lie.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.8, 0.8, 1] }) }],
        },
      ]}
    >
      <Animated.Image
        fadeDuration={0}
        source={LYING}
        onLoad={onLoad}
        style={[
          styles.fill,
          {
            transformOrigin: GROUND,
            transform: [{ scaleY: breath.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.05, 1] }) }],
          },
        ]}
      />
    </Animated.View>
  );
}

const RISE = 0.15;
interface SnoreProps extends Props {
  /** Aynalı kedide harfler düz okunsun. */
  mirror: boolean;
  from: number[];
  /** Çıktığı yer (tuval birimi). */
  x: number;
  y: number;
}
/** Uyurken yükselen z'ler. */
export function Snores({ at, size, mirror, from, x, y }: SnoreProps) {
  return (
    <View style={styles.fill} testID="momo-snores">
      {from.map((start, i) => {
        const move = (to: number) =>
          at.interpolate({ inputRange: [0, start, start + RISE, 1], outputRange: [0, 0, to * size, to * size] });
        return (
          <Animated.Text
            key={start}
            style={[
              styles.snore,
              {
                left: ((x + 73) / 146) * size,
                top: ((y + 142) / 146) * size,
                fontSize: size * (i % 2 ? 0.17 : 0.13),
                color: colors.textMuted,
                opacity: at.interpolate({
                  inputRange: [0, start, start + RISE * 0.25, start + RISE * 0.7, start + RISE, 1],
                  outputRange: [0, 0, 1, 1, 0, 0],
                }),
                transform: [{ translateX: move(0.16) }, { translateY: move(-0.26) }, { scaleX: mirror ? -1 : 1 }],
              },
            ]}
          >
            z
          </Animated.Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  snore: { position: "absolute", fontFamily: fonts.display },
});
