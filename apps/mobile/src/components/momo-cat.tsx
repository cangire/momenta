import { useEffect, useState } from "react";
import { Animated, Easing, Image, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { MomoArm } from "@/components/momo-arm";
import { BOX_IMAGES, MomoBoxBack, MomoBoxFront } from "@/components/momo-box";
import { MomoButterfly } from "@/components/momo-butterfly";
import { MomoEars } from "@/components/momo-ears";
import { MomoEyes } from "@/components/momo-eyes";
import { MomoNose, MomoSneeze } from "@/components/momo-nose";
import { MomoPopcorn } from "@/components/momo-popcorn";
import { ScratchMarks } from "@/components/momo-scratch";
import { MomoTail } from "@/components/momo-tail";
import type { CatMood, MomoMood } from "@/lib/momo";
import { hatFits, type MomoGear } from "@/lib/momo-gear";
import { SNEEZE } from "@/lib/momo-flight";
import {
  LOOP_NATIVE,
  type MomoGesture,
  MOVES,
  SLEEP_GESTURES,
  smooth,
  type Track,
  useMomoGesture,
} from "@/lib/momo-gesture";
import { useAllLoaded } from "@/lib/momo-loaded";
import { useReducedMotion } from "@/lib/reduced-motion";
import type { Season } from "@/lib/supporter-theme";

const BODY: ImageSourcePropType = require("@/assets/images/momo/body.png");
const HEADS: Record<MomoMood, ImageSourcePropType> = {
  idle: require("@/assets/images/momo/head-blank.png"),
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
/** Çatık göz kapakları ve asık ağız: açık gözlerin üstüne gelir. */
const CROSS: ImageSourcePropType = require("@/assets/images/momo/cross.png");
const YAWN: ImageSourcePropType = require("@/assets/images/momo/head-yawn.png");
const MOUTH: ImageSourcePropType = require("@/assets/images/momo/yawn.png");
const TONGUE: ImageSourcePropType = require("@/assets/images/momo/tongue.png");
const SMILE: ImageSourcePropType = require("@/assets/images/momo/smile.png");
/** Jestlerde beliren resimler: baştan yüklenir ki jest başlayınca geç gelmesin. */
const LATER: ImageSourcePropType[] = [
  TONGUE,
  SMILE,
  YAWN,
  MOUTH,
  require("@/assets/images/momo/popcorn.png"),
  require("@/assets/images/momo/butterfly.png"),
  ...BOX_IMAGES,
];
/** Her zaman duran resimler: gövde, iki kulak, dört yüz, göz akı, iki göz bebeği, burun. */
const PARTS = 11;
/** Boyun (0,-46). */
const HEAD_ORIGIN = ["50%", "65.8%", 0];
/** Esneyen ağzın üst kenarı (0,-62): oradan aşağı açılır. */
const MOUTH_ORIGIN = ["50%", "54.8%", 0];
const STILL: Track = [
  [0, 1],
  [0, 0],
];
const REST: Track = [
  [0, 1],
  [1, 1],
];
/** Sıkılan gözlerin göründüğü anlar ve ağzın açıklığı: esnerken ağır ağır, hapşırırken bir anda. */
const OPENING = [0, 0.12, 0.36, 0.62, 0.78, 1];
const SNEEZING = [0, 0.785, SNEEZE - 0.015, SNEEZE, 0.885, 0.905, 1];
const SQUINT: Partial<Record<MomoGesture, { shut: number[]; wide: Track; tall: Track }>> = {
  yawn: {
    shut: [0, 0.1, 0.118, 0.78, 0.798, 1],
    wide: smooth([OPENING, [0.5, 0.5, 1, 1, 0.5, 0.5]]),
    tall: smooth([OPENING, [0.1, 0.1, 1, 1, 0.1, 0.1]]),
  },
  chase: {
    shut: [0, 0.785, 0.793, 0.905, 0.913, 1],
    wide: smooth([SNEEZING, [0.4, 0.4, 0.55, 0.9, 0.8, 0.4, 0.4]]),
    tall: smooth([SNEEZING, [0.1, 0.1, 0.35, 0.8, 0.65, 0.1, 0.1]]),
  },
};
/** Gözlerin kapandığı ve açıldığı anlar: göz kırpar gibi çabuk. */
const ASLEEP: Partial<Record<MomoGesture, number[]>> = {
  lick: [0, 0.09, 0.106, 0.82, 0.836, 1],
  box: [0, 0.36, 0.366, 0.77, 0.776, 1],
};
/** Kutuya girince kuyruğunu yanına çeker (tuval birimi). */
const TUCK: Track = [
  [0, 0.16, 0.26, 0.85, 0.94, 1],
  [0, 0, -24, -24, 0, 0],
];
/** Tıslarken ağzın açıldığı an ve büyüklüğü. */
const HISSING = [0, 0.18, 0.26, 0.66, 0.76, 1];
const HISS = {
  shown: [0, 0.18, 0.181, 0.75, 0.751, 1],
  wide: smooth([HISSING, [0.6, 0.6, 1.05, 1, 0.6, 0.6]]),
  tall: smooth([HISSING, [0.15, 0.15, 0.75, 0.65, 0.15, 0.15]]),
};
/** Dilin kökü (0,-57.5) ve yalarken boyu: patiye değince uzar (momo-arm.tsx, lick), sonunda ağza çekilir. */
const TONGUE_ORIGIN = ["50%", "57.9%", 0];
export const TONGUE_OUT = smooth([
  [0, 0.12, 0.18, 0.26, 0.35, 0.44, 0.53, 0.62, 0.71, 0.79, 1],
  [0, 0, 1, 0.55, 1, 0.55, 1, 0.55, 1, 0, 0],
]);
/** Oturduğu yer (0,0): beden buradan eğilir. */
const GROUND_ORIGIN = ["50%", "97.3%", 0];

interface Props {
  size: number;
  mood?: CatMood;
  /** Destekçinin teması: bere, çiçek, gözlük, yaprak ya da yılbaşı şapkası. */
  season?: Season | null;
  /** Bitirdiği şeye göre taktığı gözlük ya da kulaklık. */
  gear?: MomoGear | null;
  /** Aynalı oturur: patisi ve ittiği kutu sağda, kuyruğu solda (ana sayfada çubuğun yakın kenarı sağda). */
  mirror?: boolean;
  /** Arada bir oynayacağı jestler; verilmezse yalnızca kuyruk ve göz. Uyurken yalnızca esner. */
  gestures?: MomoGesture[];
  /** Dışarıdan oynatılan jest: sevilince (pet-momo.tsx). */
  act?: { gesture: MomoGesture; at: Animated.Value };
}

/**
 * Momo: hepsi aynı tuvaldeki katmanlar. Kuyruk kıvrılır, kulaklar seğirir, gözler kırpılır, sevinince yaylanır, arada bir jest yapar. "Hareketi Azalt" açıksa
 * durur. Süs sayılır, ekran okuyucu atlar; adı ve işi üstünde durduğu düğmede yazar.
 */
export function MomoCat({ size, mood = "idle", season = null, gear = null, mirror = false, gestures, act }: Props) {
  const still = useReducedMotion();
  const own = useMomoGesture(gestures && mood === "sleep" ? SLEEP_GESTURES : gestures);
  const { gesture, at } = act ?? own;
  const acting = !!act;
  const hat = season && hatFits(season, gear) ? season : null;
  const { ready, loaded } = useAllLoaded(PARTS + (hat ? 1 : 0) + (gear ? 1 : 0));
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
    if (mood === "happy" && !acting)
      runs.push(Animated.loop(Animated.sequence([to(hop, 1, 170), to(hop, 0, 170)]), { iterations: 3 }));
    runs.forEach((r) => r.start());
    return () => {
      runs.forEach((r) => r.stop());
      [blink, hop].forEach((v) => v.setValue(0));
    };
  }, [still, mood, acting, blink, hop]);

  // Sevinince yerinde yaylanır: altı çizili olmadığından yerden kalkmaz.
  const bounce = hop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  const turn = (moves: Track) => {
    const [inputRange, degrees] = smooth(moves);
    return { rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }) };
  };
  const plain = ([inputRange, value]: Track, unit = 1) =>
    at.interpolate({ inputRange, outputRange: value.map((v) => v * unit) });
  const track = (inputRange: number[], outputRange: number[]) => at.interpolate({ inputRange, outputRange });
  const shut = gesture ? ASLEEP[gesture] : undefined;
  const boxed = gesture === "box";
  const squint = gesture ? SQUINT[gesture] : undefined;
  return (
    <Animated.View
      style={{ width: size, height: size, transformOrigin: GROUND_ORIGIN, transform: [{ scaleY: bounce }] }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`momo-${mood}`}
    >
      <View testID="momo-parts" style={[styles.layer, mirror && styles.mirror, { opacity: ready ? 1 : 0 }]}>
        {gesture === "push" ? <MomoPopcorn at={at} size={size} /> : null}
        {boxed ? <MomoBoxBack at={at} size={size} /> : null}
        {/* Kutuya çökerken zeminin altında kalan kırpılır. Katman hep durur: jest başlayınca resimler yeniden yüklenmesin. */}
        <View
          testID="momo-clip"
          collapsable={false}
          style={[
            styles.clip,
            { left: -size / 2, top: -size / 2, width: size * 2, height: size * 1.48 },
            boxed && styles.clipped,
          ]}
        >
          <Animated.View
            style={[
              styles.clip,
              { left: size / 2, top: size / 2, width: size, height: size },
              gesture && {
                transformOrigin: GROUND_ORIGIN,
                transform: [
                  { translateY: plain(smooth(MOVES[gesture].sink ?? STILL), size / 146) },
                  turn(MOVES[gesture].body),
                  { scaleY: plain(smooth(MOVES[gesture].stretch ?? REST)) },
                ],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.layer,
                { transform: [{ translateX: gesture === "box" ? plain(smooth(TUCK), size / 146) : 0 }] },
              ]}
            >
              <MomoTail size={size} mood={mood} still={still} />
            </Animated.View>
            <Image source={BODY} fadeDuration={0} onLoad={() => loaded("body")} style={styles.layer} />
            <Animated.View
              style={[
                styles.layer,
                gesture && {
                  transformOrigin: HEAD_ORIGIN,
                  transform: [
                    { translateY: plain(smooth(MOVES[gesture].nod ?? STILL), size / 146) },
                    turn(MOVES[gesture].head),
                  ],
                },
              ]}
            >
              <MomoEars mood={mood} still={still} onLoad={loaded} />
              {/* Yüzün bütün hâlleri hep yüklü: değişince geç yüklenen göz yüzünden yüz bir an boş kalmasın. */}
              <Image source={HEADS.idle} fadeDuration={0} onLoad={() => loaded("face")} style={styles.layer} />
              <MomoEyes gesture={gesture} at={at} size={size} onLoad={loaded} />
              {(["happy", "sleep"] as const).map((face) => (
                <Image
                  key={face}
                  testID={`momo-face-${face}`}
                  source={HEADS[face]}
                  fadeDuration={0}
                  onLoad={() => loaded(face)}
                  style={[styles.layer, { opacity: mood === face ? 1 : 0 }]}
                />
              ))}
              <Image
                testID="momo-face-cross"
                source={CROSS}
                fadeDuration={0}
                onLoad={() => loaded("cross")}
                style={[styles.layer, { opacity: mood === "cross" ? 1 : 0 }]}
              />
              {gesture === "hiss" ? (
                <Animated.Image
                  testID="momo-hiss"
                  source={MOUTH}
                  style={[
                    styles.layer,
                    {
                      opacity: track(HISS.shown, [0, 0, 1, 1, 0, 0]),
                      transformOrigin: MOUTH_ORIGIN,
                      transform: [{ scaleX: plain(HISS.wide) }, { scaleY: plain(HISS.tall) }],
                    },
                  ]}
                />
              ) : null}
              {/* Göz kırpma en altta: yalarken ya da hapşırırken yüzü örtmez. */}
              {mood === "idle" ? (
                <Animated.Image source={HEADS.sleep} style={[styles.layer, { opacity: blink }]} />
              ) : null}
              {shut ? (
                <Animated.Image
                  source={HEADS.sleep}
                  style={[styles.layer, { opacity: track(shut, [0, 0, 1, 1, 0, 0]) }]}
                />
              ) : null}
              {gesture === "lick" ? (
                <>
                  {/* Dil ağızdan uzar, her yalayışta biraz çekilir. */}
                  <Animated.Image
                    testID="momo-tongue"
                    source={TONGUE}
                    style={[
                      styles.layer,
                      { transformOrigin: TONGUE_ORIGIN, transform: [{ scaleY: plain(TONGUE_OUT) }] },
                    ]}
                  />
                  <Image source={SMILE} style={styles.layer} />
                </>
              ) : null}
              {squint && mood !== "happy" ? (
                <Animated.View
                  testID={gesture === "yawn" ? "momo-yawn" : "momo-sneeze"}
                  style={[styles.layer, { opacity: track(squint.shut, [0, 0, 1, 1, 0, 0]) }]}
                >
                  <Image source={YAWN} style={styles.layer} />
                  <Animated.Image
                    source={MOUTH}
                    style={[
                      styles.layer,
                      {
                        transformOrigin: MOUTH_ORIGIN,
                        transform: [{ scaleX: plain(squint.wide) }, { scaleY: plain(squint.tall) }],
                      },
                    ]}
                  />
                </Animated.View>
              ) : null}
              <MomoNose gesture={gesture} at={at} size={size} onLoad={loaded} />
              {hat ? (
                <View style={styles.layer} testID={`momo-hat-${hat}`}>
                  <Image source={HATS[hat]} fadeDuration={0} onLoad={() => loaded("hat")} style={styles.layer} />
                </View>
              ) : null}
              {gear ? (
                <View style={styles.layer} testID={`momo-gear-${gear}`}>
                  <Image source={GEAR[gear]} fadeDuration={0} onLoad={() => loaded("gear")} style={styles.layer} />
                </View>
              ) : null}
            </Animated.View>
            {/* Öbür ön bacak: aynı bacağın aynası; yalnızca iki patisini kaldırınca oynar. */}
            <View style={[styles.layer, styles.mirror]}>
              <MomoArm gesture={gesture === "cheer" ? gesture : null} at={at} size={size} />
            </View>
            <MomoArm gesture={gesture} at={at} size={size} />
          </Animated.View>
        </View>
        {boxed ? <MomoBoxFront at={at} size={size} mirror={mirror} /> : null}
        {gesture === "scratch" ? <ScratchMarks at={at} size={size} /> : null}
        {gesture === "chase" ? (
          <>
            <MomoSneeze at={at} size={size} />
            <MomoButterfly at={at} size={size} />
          </>
        ) : null}
      </View>
      {(gestures || act) && ready
        ? LATER.map((source, i) => <Image key={i} source={source} style={[styles.layer, styles.unseen]} />)
        : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  clip: { position: "absolute" },
  clipped: { overflow: "hidden" },
  unseen: { opacity: 0 },
  mirror: { transform: [{ scaleX: -1 }] },
});
