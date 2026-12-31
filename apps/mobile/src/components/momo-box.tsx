import { Animated, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { smooth, type Track } from "@/lib/momo-gesture";

const BACK: ImageSourcePropType = require("@/assets/images/momo/box-back.png");
const FRONT: ImageSourcePropType = require("@/assets/images/momo/box-front.png");
export const BOX_IMAGES = [BACK, FRONT];

/** Kutu kolun yanından kayarak gelir (tuval birimi); Momo kalkınca olduğu yerde silinir. */
const SLIDE = smooth([
  [0, 0.1, 0.13, 1],
  [-150, 4, 0, 0],
]);
const SHOWN: Track = [
  [0, 0.94, 0.99, 1],
  [1, 1, 0, 0],
];
/** İçine girince ve çıkınca hafifçe esner. */
const SQUASH = smooth([
  [0, 0.24, 0.28, 0.33, 0.84, 0.88, 0.92, 1],
  [1, 1, 0.92, 1, 1, 1.05, 1, 1],
]);
const GROUND = ["50%", "97.3%", 0];

/** Uyurken yükselen harfler: ne zaman çıktığı, yana kayması ve boyu (kedinin boyuna oran). */
const SNORES = [
  { from: 0.42, size: 0.13 },
  { from: 0.5, size: 0.17 },
  { from: 0.58, size: 0.13 },
  { from: 0.66, size: 0.17 },
];
const SNORE = 0.12;

interface Props {
  at: Animated.Value;
  size: number;
}

function Panel({ at, size, source, testID }: Props & { source: ImageSourcePropType; testID: string }) {
  const move = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  return (
    <Animated.Image
      testID={testID}
      source={source}
      fadeDuration={0}
      style={[
        styles.fill,
        {
          opacity: move(SHOWN),
          transformOrigin: GROUND,
          transform: [{ translateX: move(SLIDE, size / 146) }, { scaleY: move(SQUASH) }],
        },
      ]}
    />
  );
}

/** Kutunun arkası: Momo'dan önce çizilir. */
export const MomoBoxBack = (props: Props) => <Panel {...props} source={BACK} testID="momo-box" />;

/** Kutunun önü, Momo'nun çöken gövdesini örter; uyurken üstünde z'ler yükselir. `mirror`: aynalı kedide harfler düz okunsun. */
export function MomoBoxFront({ at, size, mirror }: Props & { mirror: boolean }) {
  return (
    <>
      <Panel at={at} size={size} source={FRONT} testID="momo-box-front" />
      <View style={styles.fill} testID="momo-snores">
        {SNORES.map(({ from, size: big }) => {
          const move = (values: number[]) =>
            at.interpolate({ inputRange: [0, from, from + SNORE, 1], outputRange: values.map((v) => v * size) });
          return (
            <Animated.Text
              key={from}
              style={[
                styles.snore,
                {
                  left: size * 0.7,
                  top: size * 0.26,
                  fontSize: size * big,
                  color: colors.textMuted,
                  opacity: at.interpolate({
                    inputRange: [0, from, from + SNORE * 0.25, from + SNORE * 0.7, from + SNORE, 1],
                    outputRange: [0, 0, 1, 1, 0, 0],
                  }),
                  transform: [
                    { translateX: move([0, 0, 0.16, 0.16]) },
                    { translateY: move([0, 0, -0.26, -0.26]) },
                    { scaleX: mirror ? -1 : 1 },
                  ],
                },
              ]}
            >
              z
            </Animated.Text>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  snore: { position: "absolute", fontFamily: fonts.display },
});
