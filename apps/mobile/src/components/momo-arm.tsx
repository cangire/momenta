import { Animated, StyleSheet, View } from "react-native";

import { smooth, type Track } from "@/lib/momo-gesture";

/** Omuz (-25,-27); scripts/momo-kedi.mjs tuvali. */
const SHOULDER = ["32.9%", "81.5%", 0];
/** Kolun kökü (gövdenin arkasında) ve kol gizliyken içeride durduğu mesafe (birim). */
export const ROOT = -4;
export const HIDDEN = 30;
/** Kuyruk gibi (momo-tail.tsx): dört kat büyük çizilip küçültülür, iç içe eklemlerle tek parça kıvrılır. */
const SCALE = 4;
const BOX = 80;
const OUTLINE = 18;
const FUR = "#F2A33A";
const BELLY = "#FFE9C7";
const LINE = "#4A2A0C";
/** Omuzdan uca: boy, kalınlık (ele doğru yavaşça genişler), hafif yay ve kıvrımdan aldığı pay. */
export const LINKS = [
  { length: 32, thick: 40, rest: 0, share: 0 },
  { length: 32, thick: 40, rest: 5, share: 0 },
  { length: 32, thick: 42, rest: 4, share: 0.12 },
  { length: 30, thick: 44, rest: -3, share: 0.24 },
  { length: 36, thick: 47, rest: -5, share: 0.32 },
  { length: 14, thick: 50, rest: -3, share: 0.32 },
];

interface Arm {
  /** Ne kadar uzandığı (tuval birimi; 0 gövdenin arkasında gizli). */
  reach: Track;
  /** Omuzdan eğimi (derece; artı yukarı). */
  lift: Track;
  /** Dirsekten uca yayılan kıvrım (derece; eksi aşağı sarkar). */
  curl: Track;
}

export const ARMS: Record<"push" | "chase", Arm> = {
  // İki yoklama, yavaş itiş, minik dokunuş. Kutuya değdiği anlar momo-popcorn.tsx'teki SLIDE ile aynı.
  push: {
    reach: [
      [0, 0.05, 0.13, 0.17, 0.21, 0.25, 0.28, 0.32, 0.36, 0.4, 0.56, 0.595, 0.625, 0.65, 0.7, 0.86, 1],
      [0, 0, 19, 24, 27, 21, 27, 30.5, 26, 30.5, 51, 45, 51, 54, 50, 0, 0],
    ],
    lift: [
      [0, 0.05, 0.13, 0.17, 0.21, 0.25, 0.28, 0.36, 0.4, 0.56, 0.595, 0.625, 0.7, 0.86, 1],
      [-10, -10, -2, -12, -13, -2, -12, -5, -13, -12, -4, -11, -11, -10, -10],
    ],
    curl: [
      [0, 0.13, 0.17, 0.21, 0.25, 0.28, 0.32, 0.36, 0.4, 0.56, 0.595, 0.625, 0.65, 0.7, 0.86, 1],
      [-30, -34, -2, 6, -30, -2, 6, -26, 0, 8, -34, 0, 18, 0, -30, -30],
    ],
  },
  // Kelebeğe iki kez uzanır; el açılır, kapanır, boş kalır.
  chase: {
    reach: [
      [0, 0.18, 0.28, 0.33, 0.37, 0.44, 0.5, 0.56, 0.6, 0.72, 1],
      [0, 0, 28, 41, 38, 22, 32, 49, 46, 0, 0],
    ],
    lift: [
      [0, 0.18, 0.28, 0.33, 0.37, 0.44, 0.5, 0.56, 0.6, 0.72, 1],
      [-5, -5, 32, 42, 34, 16, 28, 41, 34, -5, -5],
    ],
    curl: [
      [0, 0.18, 0.29, 0.34, 0.37, 0.44, 0.52, 0.57, 0.61, 0.72, 1],
      [-30, -30, 22, -8, -46, -28, 24, -8, -46, -30, -30],
    ],
  },
};

/** Momo'nun uzanan kolu: gövdenin arkasından çıkıp oraya döner. `at` jestin 0 → 1 ilerleyişi. */
export function MomoArm({ gesture, at, size }: { gesture: keyof typeof ARMS; at: Animated.Value; size: number }) {
  const { reach, lift, curl } = ARMS[gesture];
  const turn = ([inputRange, degrees]: Track) => ({
    rotate: at.interpolate({ inputRange, outputRange: degrees.map((d) => `${d}deg`) }),
  });
  const [inputRange, out] = smooth(reach);
  const translateX = at.interpolate({ inputRange, outputRange: out.map((v) => ((HIDDEN - v) / 146) * size) });
  const [curlAt, bend] = smooth(curl);

  // Önce bütün dış çizgi, üstüne renk: ek yerleri görünmez.
  const chain = (i: number, outline: boolean): React.ReactNode => {
    if (i === LINKS.length) return null;
    const { length, thick, rest, share } = LINKS[i];
    const t = thick + (outline ? OUTLINE : 0);
    const paw = i === LINKS.length - 1;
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
            backgroundColor: outline ? LINE : paw ? BELLY : FUR,
          }}
        />
        {paw && !outline
          ? [-8, 8].map((y) => (
              <View key={y} style={[styles.toe, { left: BOX / 2 + length + 6, top: BOX / 2 + y - 3 }]} />
            ))
          : null}
        {chain(i + 1, outline)}
      </Animated.View>
    );
  };
  return (
    <Animated.View
      testID={`momo-${gesture}`}
      style={[styles.fill, { transformOrigin: SHOULDER, transform: [turn(smooth(lift)), { translateX }] }]}
    >
      <View
        style={[
          styles.box,
          {
            left: ((ROOT + 73) / 146) * size - BOX / 2,
            top: ((142 - 27) / 146) * size - BOX / 2,
            // Eklemler sağa doğru dizilir; kol sola uzanır.
            transform: [{ scale: size / (146 * SCALE) }, { rotate: "180deg" }],
          },
        ]}
      >
        {chain(0, true)}
        {chain(0, false)}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  box: { position: "absolute", top: 0, width: BOX, height: BOX },
  toe: { position: "absolute", width: 16, height: 6, borderRadius: 3, backgroundColor: LINE },
});
