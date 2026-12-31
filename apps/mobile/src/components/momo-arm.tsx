import { Animated, StyleSheet, View } from "react-native";

import { type MomoGesture, smooth, type Track } from "@/lib/momo-gesture";

/** scripts/momo-kedi.mjs tuvali (146 birim): omuz gövdenin içinde, kol oradan çizgisiz çıkar. */
const SHOULDER = { x: -23, y: -34 };
/** Kuyruk gibi (momo-tail.tsx): dört kat büyük çizilip küçültülür, iç içe eklemlerle tek parça kıvrılır. */
const SCALE = 4;
const BOX = 80;
const OUTLINE = 18;
const FUR = "#F2A33A";
const LINE = "#4A2A0C";
/** Omuzdan uca: boy, kalınlık, dirsekten yay (önce aşağı sarkar, sonra uca doğru kalkar) ve kıvrımdan aldığı pay. */
export const LINKS = [
  { length: 30, thick: 36, rest: -20, share: 0 },
  { length: 30, thick: 39, rest: 8, share: 0.05 },
  { length: 30, thick: 41, rest: 14, share: 0.15 },
  { length: 30, thick: 42, rest: 14, share: 0.25 },
  { length: 28, thick: 44, rest: 8, share: 0.3 },
  { length: 26, thick: 48, rest: -6, share: 0.25 },
];
/** Omuzdan parmak ucuna, kol açıkken (birim). */
const LENGTH = 50;

interface Arm {
  /** Patinin ucu: [an, x, y] (tuval birimi). Eğim ve uzunluk buradan çıkar. */
  paw: [at: number, x: number, y: number][];
  /** Dirsekten uca yayılan kıvrım (derece; eksi aşağı sarkar). */
  curl: Track;
}
/** Patisi önünde yerdeyken: jest burada başlar ve biter. */
const DOWN = [-25, -5] as const;

export const ARMS: Record<MomoGesture, Arm> = {
  // Pati ağza çıkar, dört kez iner kalkar.
  lick: {
    paw: [
      [0, ...DOWN],
      [0.06, ...DOWN],
      [0.16, -8, -58],
      [0.25, -11, -52],
      [0.35, -8, -58],
      [0.45, -11, -52],
      [0.55, -8, -58],
      [0.65, -11, -52],
      [0.74, -8, -58],
      [0.88, ...DOWN],
      [1, ...DOWN],
    ],
    curl: [
      [0, 0.06, 0.16, 0.74, 0.88, 1],
      [0, 0, 24, 24, 0, 0],
    ],
  },
  // Üç hızlı çekiş.
  scratch: {
    paw: [
      [0, ...DOWN],
      [0.08, ...DOWN],
      [0.2, -56, -58],
      [0.31, -55, -20],
      [0.42, -56, -58],
      [0.52, -55, -20],
      [0.63, -56, -58],
      [0.74, -55, -20],
      [0.87, ...DOWN],
      [1, ...DOWN],
    ],
    curl: [
      [0, 0.08, 0.2, 0.27, 0.42, 0.48, 0.63, 0.7, 0.87, 1],
      [0, 0, 40, -44, 40, -44, 40, -44, 0, 0],
    ],
  },
  // Yana gerinir, ucu titrer.
  yawn: {
    paw: [
      [0, ...DOWN],
      [0.1, ...DOWN],
      [0.34, -68, -50],
      [0.44, -70, -53],
      [0.52, -69, -51],
      [0.6, -70, -53],
      [0.84, ...DOWN],
      [1, ...DOWN],
    ],
    curl: [
      [0, 0.1, 0.34, 0.46, 0.6, 0.84, 1],
      [0, 0, 10, 46, 46, 0, 0],
    ],
  },
  // İki yoklama, yavaş itiş, minik dokunuş. Kutuya değdiği anlar momo-popcorn.tsx'teki SLIDE ile aynı.
  push: {
    paw: [
      [0, ...DOWN],
      [0.07, ...DOWN],
      [0.13, -44, -24],
      [0.17, -50, -16],
      [0.21, -53, -17],
      [0.25, -46, -23],
      [0.28, -53, -17],
      [0.32, -56, -18],
      [0.36, -50, -23],
      [0.4, -56, -19],
      [0.56, -67, -23],
      [0.595, -61, -28],
      [0.625, -67, -23],
      [0.65, -70, -23],
      [0.7, -66, -24],
      [0.84, ...DOWN],
      [1, ...DOWN],
    ],
    curl: [
      [0, 0.07, 0.13, 0.17, 0.21, 0.25, 0.28, 0.32, 0.36, 0.4, 0.56, 0.595, 0.625, 0.65, 0.7, 0.84, 1],
      [0, 0, -48, 0, 14, -44, 0, 14, -40, 0, 16, -46, 0, 28, 0, 0, 0],
    ],
  },
  // Kelebeğe iki kez uzanır; pati açılır, kapanır, boş kalır.
  chase: {
    paw: [
      [0, ...DOWN],
      [0.2, ...DOWN],
      [0.28, -48, -46],
      [0.33, -61, -63],
      [0.37, -59, -52],
      [0.44, -44, -34],
      [0.5, -50, -44],
      [0.56, -66, -66],
      [0.6, -64, -52],
      [0.72, ...DOWN],
      [1, ...DOWN],
    ],
    curl: [
      [0, 0.2, 0.29, 0.34, 0.37, 0.44, 0.52, 0.57, 0.61, 0.72, 1],
      [0, 0, 40, 0, -60, -40, 42, 0, -60, 0, 0],
    ],
  },
};

/** Patinin ucundan omuzdaki eğime (derece; artı yukarı) ve boya (1: açık). Kol kısalınca öne doğru bükülmüş sayılır. */
export function aim(paw: Arm["paw"]): { lift: Track; reach: Track } {
  const at = paw.map(([t]) => t);
  const lift = paw.map(([, x, y]) => (Math.atan2(SHOULDER.y - y, SHOULDER.x - x) * 180) / Math.PI);
  const reach = paw.map(([, x, y]) => Math.hypot(x - SHOULDER.x, y - SHOULDER.y) / LENGTH);
  return { lift: [at, lift], reach: [at, reach] };
}

/** Momo'nun uzanan kolu: omuzdan açılır, iş bitince patisini önüne koyar. `at` jestin 0 → 1 ilerleyişi. */
export function MomoArm({ gesture, at, size }: { gesture: MomoGesture; at: Animated.Value; size: number }) {
  const { paw, curl } = ARMS[gesture];
  const { lift, reach } = aim(paw);
  const turn = ([inputRange, degrees]: Track) => ({
    rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }),
  });
  const [inputRange, outputRange] = smooth(reach);
  const [curlAt, bend] = smooth(curl);

  // Önce bütün dış çizgi, üstüne renk: ek yerleri görünmez.
  const chain = (i: number, outline: boolean): React.ReactNode => {
    if (i === LINKS.length) return null;
    const { length, thick, rest, share } = LINKS[i];
    const t = thick + (outline ? OUTLINE : 0);
    return (
      <Animated.View
        style={[
          styles.box,
          { left: i ? LINKS[i - 1].length : 0, transform: [turn([curlAt, bend.map((d) => rest + d * share)])] },
        ]}
      >
        <View
          style={{
            position: "absolute",
            left: (BOX - t) / 2,
            top: (BOX - t) / 2,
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
        {chain(i + 1, outline)}
      </Animated.View>
    );
  };
  return (
    <Animated.View
      testID={`momo-${gesture}`}
      style={[
        styles.box,
        {
          left: ((SHOULDER.x + 73) / 146) * size - BOX / 2,
          top: ((SHOULDER.y + 142) / 146) * size - BOX / 2,
          opacity: at.interpolate({ inputRange: [0, 0.06, 0.88, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { scale: size / (146 * SCALE) },
            turn(smooth(lift)),
            // Eklemler sağa doğru dizilir; kol sola uzanır.
            { rotate: "180deg" },
            { scaleX: at.interpolate({ inputRange, outputRange }) },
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
  toe: { position: "absolute", width: 16, height: 6, borderRadius: 3, backgroundColor: LINE },
});
