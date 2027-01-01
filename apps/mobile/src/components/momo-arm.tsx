import { Animated, StyleSheet, View } from "react-native";

import { KneadClaws } from "@/components/momo-cushion";
import { PAD_BOX, PawPad, showsPad } from "@/components/momo-scratch";
import { type MomoGesture, smooth, type Track } from "@/lib/momo-gesture";
import { PRESSES } from "@/lib/momo-knead";
import { TAP } from "@/lib/momo-nap";
import { sec } from "@/lib/momo-plan";
import { SWIPES } from "@/lib/momo-stand";
import { UNDER } from "@/lib/momo-wash";
import { at as yarn, GRAB, HELD, POKE, SLIP } from "@/lib/momo-yarn";

/** scripts/momo-kedi.mjs tuvali (146 birim): omuz gövdenin içinde, kol oradan çizgisiz çıkar. */
const SHOULDER = { x: -23, y: -34 };
/** Kuyruk gibi (momo-tail.tsx): dört kat büyük çizilip küçültülür, iç içe eklemlerle tek parça kıvrılır. */
const SCALE = 4;
const BOX = 80;
const OUTLINE = 18;
const FUR = "#F2A33A";
const LINE = "#4A2A0C";
/** Omuzdan uca: boy, kalınlık ve kıvrımdan aldığı pay. */
export const LINKS = [
  { length: 30, thick: 36, share: 0 },
  { length: 30, thick: 39, share: 0.1 },
  { length: 30, thick: 41, share: 0.2 },
  { length: 30, thick: 42, share: 0.25 },
  { length: 28, thick: 44, share: 0.25 },
  { length: 22, thick: 48, share: 0.2 },
];
/** Yalnızca ilk beş eklem uzayıp kısalır, pati ezilmez (birim): açıkken boyları ve patinin boyu. */
const ARM_LENGTH = 37;
const PAW_LENGTH = 11.5;
/** Kıvrımın ucun yönüne etkisi: bu payı omuzdan geri alınır, pati hedefinde kalır. */
const DRIFT = 0.42;

/** [an, x, y, kıvrım]: patinin ucu (tuval birimi) ve kolun yayı (derece; artı ucu yukarı kalkar). Eğim ve uzunluk buradan çıkar. */
type Step = [at: number, x: number, y: number, bend: number];
/** Otururken bastığı yer: zeminin biraz önü, ana sayfada çubuğun kenarından üstüne sarkar. Her jest burada başlar ve biter. */
export const DOWN = [-14.5, 9, 0] as const;

/** Karnına eğilirken patileri biraz açılıp yere dayanır. */
const BRACED: Step[] = [
  [0.63, -21, 8, 0],
  [0.94, -21, 8, 0],
  [0.985, ...DOWN],
  [1, ...DOWN],
];

const scratching = (other: boolean): Step[] => [
  [0, ...DOWN],
  [0.07, ...DOWN],
  [0.11, -46, -30, 20],
  [0.17, -30, -58, 20],
  ...SWIPES.filter((w) => w.other === other).flatMap(({ from, to, x, top, bottom }): Step[] => [
    [from, x, top, 15],
    // Kolu kısalarak iner: pati yana açılmadan çeker.
    [from + (to - from) * 0.45, -36, -51, 5],
    [to, -38, bottom, 0],
  ]),
  [0.83, -37, -16, 5],
  [0.9, ...DOWN],
  [1, ...DOWN],
];

/** Biri basarken öbürü kalkar. */
const kneading = (other: boolean): Step[] => [
  [0, ...DOWN],
  [0.15, ...DOWN],
  ...PRESSES.map((p): Step => (p.other === other ? [p.at, -17, 3, 0] : [p.at, -27, -13, 25])),
  [0.86, ...DOWN],
  [1, ...DOWN],
];

/** Yumağı kucağında çevirirken patileri sırayla kalkıp iner. */
const cradling = (other: boolean): Step[] => [
  [yarn(HELD), -13, -12, 20],
  ...[5.55, 5.75, 5.95, 6.15].map((t, i): Step => [yarn(t), -12, (i % 2 === 1) === other ? -13 : -6, 20]),
  [yarn(SLIP), -9, -10, 20],
];

export const ARMS: Partial<Record<MomoGesture, Step[]>> = {
  // Pati yandan ağza çıkar, dört kez iner kalkar.
  lick: [
    [0, ...DOWN],
    [0.05, ...DOWN],
    [0.11, -50, -28, 20],
    [0.18, -2, -53, 85],
    [0.26, -4, -49, 75],
    [0.35, -2, -53, 85],
    [0.44, -4, -49, 75],
    [0.53, -2, -53, 85],
    [0.62, -4, -49, 75],
    [0.71, -2, -53, 85],
    [0.81, -50, -30, 20],
    [0.91, ...DOWN],
    [1, ...DOWN],
  ],
  // Arka ayaklarının üstünde ekranı tırmalar; öbür pati sıradaki çekişi yapar. Anları: lib/momo-stand.ts.
  scratch: scratching(false),
  // Minderde hamur yoğurur.
  knead: kneading(false),
  // Patisini uzatır, sevilirken usulca oynatır.
  paw: [
    [0, ...DOWN],
    [0.05, ...DOWN],
    [0.22, -50, -56, 40],
    [0.36, -48, -51, 30],
    [0.5, -50, -56, 40],
    [0.64, -48, -51, 30],
    [0.76, -50, -55, 40],
    [0.92, ...DOWN],
    [1, ...DOWN],
  ],
  // "Dokunma": patisini kaldırıp iki kez hızla indirir.
  swat: [
    [0, ...DOWN],
    [0.04, ...DOWN],
    [0.2, -50, -64, 45],
    [0.3, -58, -30, -10],
    [0.45, -50, -62, 45],
    [0.55, -58, -30, -10],
    [0.66, -54, -34, 0],
    [0.84, ...DOWN],
    [1, ...DOWN],
  ],
  // Yaşasın: iki pati birden havada sallanır (öbür bacak aynısının aynası).
  cheer: [
    [0, ...DOWN],
    [0.08, ...DOWN],
    [0.24, -56, -66, 30],
    [0.36, -50, -60, 45],
    [0.48, -56, -66, 30],
    [0.6, -50, -60, 45],
    [0.72, -56, -66, 30],
    [0.92, ...DOWN],
    [1, ...DOWN],
  ],
  // İki yoklama, yavaş itiş, minik dokunuş. Kutuya değdiği anlar momo-popcorn.tsx'teki SLIDE ile aynı.
  push: [
    [0, ...DOWN],
    [0.05, ...DOWN],
    [0.13, -43, -26, 0],
    [0.17, -50, -17, 35],
    [0.21, -53, -17, 45],
    [0.25, -46, -24, 5],
    [0.28, -53, -17, 35],
    [0.32, -56.5, -18, 45],
    [0.36, -50, -24, 5],
    [0.4, -56.5, -18, 35],
    [0.56, -67, -20, 45],
    [0.595, -61, -26, 0],
    [0.625, -67, -20, 35],
    [0.65, -69.5, -20, 55],
    [0.7, -65, -22, 30],
    [0.78, -40, -12, 10],
    [0.85, ...DOWN],
    [1, ...DOWN],
  ],
  // Kenarda sallanan kutuya üstten dokunup düşürür: lib/momo-nap.ts, TAP.
  box: [
    [0, ...DOWN],
    [sec(TAP - 0.6), ...DOWN],
    [sec(TAP - 0.3), -42, -52, 20],
    [sec(TAP), -53, -41, 45],
    [sec(TAP + 0.25), -62, -34, 40],
    [sec(TAP + 0.65), -46, -24, 10],
    [sec(TAP + 0.95), ...DOWN],
    [1, ...DOWN],
  ],
  // Yumağı dürter, öbür yanından kavrayıp kucağına çeker, kaçınca arkasından uzanır: lib/momo-yarn.ts.
  yarn: [
    [0, ...DOWN],
    [yarn(2.45), ...DOWN],
    [yarn(2.66), -48, -40, 25],
    [yarn(POKE), -47, -19, 25],
    [yarn(2.98), -57, -15, 30],
    [yarn(3.25), -44, -20, 5],
    [yarn(3.5), ...DOWN],
    [yarn(4.6), ...DOWN],
    [yarn(4.76), -52, -44, 35],
    [yarn(GRAB), -69, -20, 30],
    [yarn((GRAB + HELD) / 2), -43, -18, 25],
    ...cradling(false),
    [yarn(6.45), -48, -36, 20],
    [yarn(6.7), -56, -28, 0],
    [yarn(7.1), ...DOWN],
    [1, ...DOWN],
  ],
  // Yaladığı patisiyle üç kez kulağından yanağına siler.
  wash: [
    [0, ...DOWN],
    [0.0336, ...DOWN],
    [0.0756, -50, -28, 20],
    [0.1176, -2, -53, 85],
    [0.1512, -4, -49, 75],
    [0.1848, -2, -53, 85],
    [0.2184, -4, -49, 75],
    [0.252, -2, -53, 85],
    [0.294, -35, -80, 40],
    [0.336, -18, -62, 70],
    [0.378, -35, -80, 40],
    [0.42, -18, -62, 70],
    [0.462, -35, -80, 40],
    [0.504, -18, -62, 70],
    [0.54, -50, -30, 20],
    [UNDER[0][1], ...DOWN],
    ...BRACED,
  ],
  // Kelebeğe iki kez uzanır; pati açılır, kapanır, boş kalır.
  chase: [
    [0, ...DOWN],
    [0.149, ...DOWN],
    [0.223, -50, -40, 70],
    [0.273, -62, -60, 40],
    [0.306, -60, -48, -15],
    [0.363, -46, -34, 10],
    [0.413, -52, -42, 70],
    [0.463, -66, -64, 40],
    [0.496, -64, -48, -15],
    [0.553, -44, -17, 10],
    [0.595, ...DOWN],
    [1, ...DOWN],
  ],
};

/** Öbür ön bacağın da oynadığı jestler (aynada, kendi yanından bakınca). */
export const OTHER_ARM: Partial<Record<MomoGesture, Step[]>> = {
  cheer: ARMS.cheer,
  scratch: scratching(true),
  knead: kneading(true),
  wash: [[0, ...DOWN], [UNDER[0][1], ...DOWN], ...BRACED],
  yarn: [
    [0, ...DOWN],
    [yarn(4.95), ...DOWN],
    [yarn(5.15), -40, -14, 20],
    ...cradling(true),
    [yarn(6.5), -18, -4, 5],
    [yarn(6.8), ...DOWN],
    [1, ...DOWN],
  ],
};

const REST: Step[] = [
  [0, ...DOWN],
  [1, ...DOWN],
];

/** Omuzdaki eğim (derece; artı yukarı), ilk eklemlerin boyu (1: açık) ve kıvrım. */
export function aim(steps: Step[]): { lift: Track; reach: Track; bend: Track } {
  const at = steps.map(([t]) => t);
  const lift = steps.map(
    ([, x, y, bend]) => (Math.atan2(SHOULDER.y - y, SHOULDER.x - x) * 180) / Math.PI - bend * DRIFT,
  );
  const reach = steps.map(([, x, y]) => (Math.hypot(x - SHOULDER.x, y - SHOULDER.y) - PAW_LENGTH) / ARM_LENGTH);
  return { lift: [at, lift], reach: [at, reach], bend: [at, steps.map((s) => s[3])] };
}

interface Props {
  /** Oynadığı jest; yoksa yere basar. */
  gesture: MomoGesture | null;
  at: Animated.Value;
  size: number;
  /** Öbür ön bacak: aynada çizilir, yalnızca iki patili jestlerde oynar. */
  other?: boolean;
}

/**
 * Momo'nun ön bacağı: otururken yere basar, jestte omuzdan kalkıp uzanır, sonra yerine iner. Hep aynı parça olduğu için
 * hiçbir anda belirip kaybolmaz. `at` jestin 0 → 1 ilerleyişi.
 */
export function MomoArm({ gesture, at, size, other = false }: Props) {
  const acts = gesture ? (other ? OTHER_ARM : ARMS)[gesture] : undefined;
  const steps = acts ?? REST;
  const { lift, reach, bend } = aim(steps);
  const turn = ([inputRange, degrees]: Track) => ({
    rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }),
  });
  const [inputRange, open] = smooth(reach);
  const [bendAt, angle] = smooth(bend);

  // Önce bütün dış çizgi, üstüne renk: ek yerleri görünmez.
  const chain = (i: number, outline: boolean): React.ReactNode => {
    if (i === LINKS.length) return null;
    const { length, thick, share } = LINKS[i];
    const before = i ? LINKS[i - 1].length : 0;
    const t = thick + (outline ? OUTLINE : 0);
    return (
      <Animated.View
        style={[
          styles.box,
          {
            left: before,
            transform: [
              { translateX: at.interpolate({ inputRange, outputRange: open.map((v) => before * (v - 1)) }) },
              turn([bendAt, angle.map((d) => d * share)]),
            ],
          },
        ]}
      >
        {i === LINKS.length - 1 && outline && acts && gesture === "knead" ? (
          <KneadClaws at={at} other={other} left={BOX / 2 + length} top={BOX / 2} />
        ) : null}
        <View
          style={{
            position: "absolute",
            left: (BOX - t) / 2,
            top: (BOX - t) / 2,
            // Sonraki eklem uzaklaşınca (açıklık 1'i geçince) arada boşluk kalmasın.
            width: length + t,
            height: t,
            borderRadius: t / 2,
            backgroundColor: outline ? LINE : FUR,
          }}
        />
        {i === LINKS.length - 1 && !outline
          ? [-8, 8].map((y) => (
              <View key={y} style={[styles.toe, { left: BOX / 2 + length + 4, top: BOX / 2 + y - 3 }]} />
            ))
          : null}
        {i === LINKS.length - 1 && acts && showsPad(gesture) ? (
          <View style={[styles.pad, { left: BOX / 2 + length - PAD_BOX / 2 }]}>
            <PawPad gesture={gesture} at={at} outline={outline} other={other} />
          </View>
        ) : null}
        {chain(i + 1, outline)}
      </Animated.View>
    );
  };
  return (
    <Animated.View
      testID={!acts ? "momo-leg" : other ? `momo-${gesture}-other` : `momo-${gesture}`}
      style={[
        styles.box,
        {
          left: ((SHOULDER.x + 73) / 146) * size - BOX / 2,
          top: ((SHOULDER.y + 142) / 146) * size - BOX / 2,
          transform: [
            { scale: size / (146 * SCALE) },
            turn(smooth(lift)),
            // Eklemler sağa doğru dizilir; kol sola uzanır.
            { rotate: "180deg" },
          ],
        },
      ]}
    >
      {chain(0, true)}
      {/* Omuz: dış çizginin yuvarlak başını örter, kol gövdeye karışır. */}
      <View style={styles.shoulder} />
      {chain(0, false)}
    </Animated.View>
  );
}

const ROUND = 58;
const styles = StyleSheet.create({
  box: { position: "absolute", top: 0, width: BOX, height: BOX },
  shoulder: {
    position: "absolute",
    left: (BOX - ROUND) / 2,
    top: (BOX - ROUND) / 2,
    width: ROUND,
    height: ROUND,
    borderRadius: ROUND / 2,
    backgroundColor: FUR,
  },
  pad: { position: "absolute", top: (BOX - PAD_BOX) / 2, width: PAD_BOX, height: PAD_BOX },
  toe: { position: "absolute", width: 16, height: 6, borderRadius: 3, backgroundColor: LINE },
});
