import { useEffect, useState } from "react";
import { Animated, Easing, Image, type ImageSourcePropType, StyleSheet, View } from "react-native";

import { GestureGate, GestureImage } from "@/components/gesture-image";
import { MomoArm } from "@/components/momo-arm";
import { MomoButterfly } from "@/components/momo-butterfly";
import { CUSHION_IMAGE, MomoCushion } from "@/components/momo-cushion";
import { MomoEars } from "@/components/momo-ears";
import { MomoEyes } from "@/components/momo-eyes";
import { LyingBody, NAP_IMAGES, NapBehind, NapFront, Snores } from "@/components/momo-nap";
import { MomoNose, MomoSneeze } from "@/components/momo-nose";
import { MomoPopcorn } from "@/components/momo-popcorn";
import { ScratchMarks } from "@/components/momo-scratch";
import { MomoSide, SIDE_IMAGES } from "@/components/momo-side";
import { HindLegs, RaisedLeg, STAND_IMAGES, UprightBody } from "@/components/momo-stand";
import { MomoTail } from "@/components/momo-tail";
import { MomoWhiskers } from "@/components/momo-whiskers";
import type { CatMood, MomoMood } from "@/lib/momo";
import { hatFits, type MomoGear } from "@/lib/momo-gear";
import { ASLEEP, HISS, SQUINT, TONGUES } from "@/lib/momo-face";
import {
  FLAT,
  FULL,
  LOOP_NATIVE,
  type MomoGesture,
  MOVES,
  SLEEP_GESTURES,
  smooth,
  type Track,
  useWave,
} from "@/lib/momo-gesture";
import { useMomoGesture } from "@/lib/momo-play";
import { PERCH } from "@/lib/momo-knead";
import { LIE_HEAD, LIE_MS, NIGHT_SNORES } from "@/lib/momo-lie";
import { NAP_HEAD, SITTER } from "@/lib/momo-nap";
import { useAllLoaded } from "@/lib/momo-loaded";
import { FRONT } from "@/lib/momo-side";
import { RISE, SEATED } from "@/lib/momo-stand";
import { OVER, UNDER } from "@/lib/momo-wash";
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
  ...NAP_IMAGES,
  ...SIDE_IMAGES,
  ...STAND_IMAGES,
  CUSHION_IMAGE,
];
/** Her zaman duran resimler: oturan ve yatan gövde, iki kulak, dört yüz, göz akı, iki göz bebeği, burun, iki bıyık. */
const PARTS = 14;
/** Başın ortası (0,-78): yatarken ve sıçrarken baş buradan taşınır. */
const POSE_ORIGIN = ["50%", "43.8%", 0];
/** Boyun (0,-46). */
const HEAD_ORIGIN = ["50%", "65.8%", 0];
/** Esneyen ağzın üst kenarı (0,-62): oradan aşağı açılır. */
const MOUTH_ORIGIN = ["50%", "54.8%", 0];
const TONGUE_ORIGIN = ["50%", "57.9%", 0]; // Dilin kökü (0,-57.5).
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
  /** Kıvrılıp yatar: gece uykusu. Verilmezse uyuyunca yatar. */
  lying?: boolean;
}

/** Momo: hepsi aynı tuvaldeki katmanlar. "Hareketi Azalt" açıksa durur. Süs sayılır, ekran okuyucu atlar; adı ve işi üstünde durduğu düğmede yazar. */
export function MomoCat({
  size,
  mood = "idle",
  season = null,
  gear = null,
  mirror = false,
  gestures,
  act,
  lying = mood === "sleep",
}: Props) {
  const still = useReducedMotion();
  const own = useMomoGesture(gestures && mood === "sleep" ? SLEEP_GESTURES : gestures);
  const { gesture, at: playing } = act ?? own;
  const acting = !!act;
  const hat = season && hatFits(season, gear) ? season : null;
  const { ready, loaded } = useAllLoaded(PARTS + (hat ? 1 : 0) + (gear ? 1 : 0));
  const [blink] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));
  const [lie] = useState(() => new Animated.Value(lying ? 1 : 0));
  // Parçalar jest yokken de canlı bir değere bağlıdır: sabit değere geçerse iPhone yarıda kesilen jestin son karesinde bırakıyor.
  const at = gesture ? playing : lie;
  const breath = useWave(5200, still || !lying);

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

  useEffect(() => {
    Animated.timing(lie, {
      toValue: lying ? 1 : 0,
      duration: still ? 0 : LIE_MS,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: LOOP_NATIVE,
    }).start();
  }, [lying, still, lie]);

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
  const tongue = gesture ? TONGUES[gesture] : undefined;
  const moves = gesture ? MOVES[gesture] : undefined;
  const boxed = gesture === "box";
  const stands = gesture === "scratch";
  const kneads = gesture === "knead";
  // Doğrulunca ya da minderdeyken yerden yükselir.
  const rise = stands ? RISE : kneads ? PERCH : undefined;
  const squint = gesture ? SQUINT[gesture] : undefined;
  // Başın yeri: kutu jestinde kendi yolu, yoksa oturma ile yatma arası.
  const pose = (nap: Track, to: number, from = 0, unit = 1) =>
    boxed ? plain(nap, unit) : lie.interpolate({ inputRange: [0, 1], outputRange: [from * unit, to * unit] });
  const poseTilt = boxed
    ? at.interpolate({ inputRange: NAP_HEAD.tilt[0], outputRange: NAP_HEAD.tilt[1].map((d) => `${d}deg`) })
    : lie.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${LIE_HEAD.tilt}deg`] });
  const curls = gesture === "wash";
  const arms = (
    <>
      {/* Öbür ön bacak: aynı bacağın aynası; yalnızca iki patili jestlerde oynar. */}
      <View style={[styles.layer, styles.mirror]}>
        <MomoArm gesture={gesture} at={at} size={size} other />
      </View>
      <MomoArm gesture={gesture} at={at} size={size} />
    </>
  );
  // Oturan gövde: yatarken alçalıp yerini yatan gövdeye bırakır.
  const sitter = {
    opacity: boxed
      ? plain(SITTER.shown)
      : lie.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: [1, 1, 0, 0] }),
    transformOrigin: GROUND_ORIGIN,
    transform: [
      { translateX: boxed ? plain(SITTER.x, size / 146) : 0 },
      { scaleY: boxed ? plain(SITTER.tall) : lie.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.6, 0.6] }) },
    ],
  };
  return (
    <GestureGate value={own.hold}>
      <Animated.View
        style={{ width: size, height: size, transformOrigin: GROUND_ORIGIN, transform: [{ scaleY: bounce }] }}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID={`momo-${mood}`}
      >
        <View testID="momo-parts" style={[styles.layer, mirror && styles.mirror, { opacity: ready ? 1 : 0 }]}>
          {gesture === "push" ? <MomoPopcorn at={at} size={size} /> : null}
          {stands ? <HindLegs at={at} /> : null}
          <Animated.View
            style={[
              styles.layer,
              {
                transformOrigin: GROUND_ORIGIN,
                transform: [
                  turn(moves?.body ?? FLAT),
                  { scaleY: plain(smooth(moves?.stretch ?? FULL)) },
                  { translateY: plain(rise ?? FLAT, size / 146) },
                ],
              },
            ]}
          >
            <Animated.View style={[styles.layer, sitter]}>
              <MomoTail size={size} mood={mood} still={still} />
              {curls ? <RaisedLeg at={at} /> : null}
              {stands ? <UprightBody at={at} /> : null}
              <Animated.Image
                source={BODY}
                fadeDuration={0}
                onLoad={() => loaded("body")}
                style={[styles.layer, { opacity: plain(stands ? SEATED : FULL) }]}
              />
            </Animated.View>
            <LyingBody lie={lie} breath={breath} onLoad={() => loaded("lying")} />
            {boxed ? <NapBehind at={at} size={size} /> : null}
            {curls ? <Animated.View style={[styles.layer, { opacity: plain(UNDER) }]}>{arms}</Animated.View> : null}
            <Animated.View
              style={[
                styles.layer,
                {
                  transformOrigin: POSE_ORIGIN,
                  transform: [
                    { translateX: pose(NAP_HEAD.x, LIE_HEAD.x, 0, size / 146) },
                    { translateY: pose(NAP_HEAD.y, LIE_HEAD.y, 0, size / 146) },
                    { rotate: poseTilt },
                    { scale: pose(NAP_HEAD.scale, LIE_HEAD.scale, 1) },
                  ],
                },
              ]}
            >
              <Animated.View
                style={[
                  styles.layer,
                  {
                    opacity: plain(boxed ? FRONT : FULL),
                    transformOrigin: HEAD_ORIGIN,
                    transform: [
                      { translateY: plain(smooth(moves?.nod ?? FLAT), size / 146) },
                      turn(moves?.head ?? FLAT),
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
                  <GestureImage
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
                  <GestureImage
                    source={HEADS.sleep}
                    style={[styles.layer, { opacity: track(shut, [0, 0, 1, 1, 0, 0]) }]}
                  />
                ) : null}
                {tongue ? (
                  <>
                    {/* Dil ağızdan uzar, her yalayışta biraz çekilir. */}
                    <GestureImage
                      testID="momo-tongue"
                      source={TONGUE}
                      style={[styles.layer, { transformOrigin: TONGUE_ORIGIN, transform: [{ scaleY: plain(tongue) }] }]}
                    />
                    <GestureImage source={SMILE} style={styles.layer} />
                  </>
                ) : null}
                {squint && mood !== "happy" ? (
                  <Animated.View
                    testID={gesture === "chase" ? "momo-sneeze" : "momo-yawn"}
                    style={[styles.layer, { opacity: track(squint.shut, [0, 0, 1, 1, 0, 0]) }]}
                  >
                    <GestureImage source={YAWN} style={styles.layer} />
                    <GestureImage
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
                <MomoWhiskers mood={mood} gesture={gesture} at={at} still={still} onLoad={loaded} />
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
              {boxed ? (
                <MomoSide
                  at={at}
                  size={size}
                  hat={hat}
                  gear={gear}
                  hatImage={hat && HATS[hat]}
                  gearImage={gear && GEAR[gear]}
                />
              ) : null}
            </Animated.View>
            {kneads ? <MomoCushion at={at} size={size} /> : null}
            <Animated.View style={[styles.layer, sitter]}>
              {curls ? <Animated.View style={[styles.layer, { opacity: plain(OVER) }]}>{arms}</Animated.View> : arms}
            </Animated.View>
          </Animated.View>
          {boxed ? <NapFront at={at} size={size} mirror={mirror} /> : null}
          {lying && !still && !gesture ? (
            <Snores at={breath} size={size} mirror={mirror} from={NIGHT_SNORES} x={10} y={-82} />
          ) : null}
          {stands ? <ScratchMarks at={at} size={size} /> : null}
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
    </GestureGate>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  unseen: { opacity: 0 },
  mirror: { transform: [{ scaleX: -1 }] },
});
