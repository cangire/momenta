import { Animated, StyleSheet, View } from "react-native";

import type { CatMood } from "@/lib/momo";
import { useWave } from "@/lib/momo-gesture";

/** scripts/momo-kedi.mjs tuvali: 146 birim; kuyruğun kökü (31,-13). */
const ROOT = [(31 + 73) / 146, (142 - 13) / 146];
/**
 * Kuyruk dört kat büyük ve çift sayı ölçülerle çizilip topluca küçültülür: küçük kesirli ölçülerde her parça ayrı
 * yuvarlanır, renk dış çizginin üstünde kayar.
 */
const SCALE = 4;
const BOX = 80;
const FUR = "#F2A33A";
const DARK = "#C9741A";
const LINE = "#4A2A0C";
const OUTLINE = 18;

/** Kökten uca eklemler: bir öncekine göre duruş açısı, salınım (derece), boy ve kalınlık. Uca doğru daha çok kıvrılır. */
export const LINKS = [
  { rest: 2, swing: 2, length: 30, thick: 56 },
  { rest: -12, swing: 3, length: 30, thick: 56 },
  { rest: -21, swing: 4, length: 28, thick: 56 },
  { rest: -25, swing: 6, length: 28, thick: 54 },
  { rest: -24, swing: 8, length: 28, thick: 52 },
  { rest: -10, swing: 10, length: 28, thick: 52 },
  { rest: 12, swing: 13, length: 26, thick: 50 },
  { rest: 24, swing: 16, length: 26, thick: 48 },
];
/** Bir dalganın süresi ve büyüklüğü: sevinince hızlı, uyurken ağır ve küçük, kızınca sert. */
const PACE: Record<CatMood, [ms: number, scale: number]> = {
  idle: [3000, 1],
  happy: [1000, 1.15],
  sleep: [6500, 0.45],
  cross: [800, 1.5],
};
const STEPS = 24;

/** Eklemin dalga boyunca açıları: her eklem öncekinden biraz geç kalır, kıvrım kökten uca yürür. Başı ve sonu aynıdır. */
export function linkAngles(i: number, scale = 1): number[] {
  const { rest, swing } = LINKS[i];
  return Array.from(
    { length: STEPS + 1 },
    (_, s) => rest + scale * swing * Math.sin((2 * Math.PI * s) / STEPS - i * 0.55),
  );
}

/** Momo'nun kuyruğu: iç içe eklemler. Önce bütün dış çizgi, üstüne renk çizilir; ek yerleri görünmez. */
export function MomoTail({ size, mood, still }: { size: number; mood: CatMood; still: boolean }) {
  const [duration, scale] = PACE[mood];
  const wave = useWave(duration, still);
  const inputRange = Array.from({ length: STEPS + 1 }, (_, s) => s / STEPS);
  const chain = (i: number, outline: boolean): React.ReactNode => {
    if (i === LINKS.length) return null;
    const { length, thick } = LINKS[i];
    const t = thick + (outline ? OUTLINE : 0);
    const tip = i === LINKS.length - 1;
    return (
      <Animated.View
        style={{
          position: "absolute",
          // Eklem kutunun ortasındadır; kutu ortasından döner.
          left: i ? LINKS[i - 1].length : 0,
          top: 0,
          width: BOX,
          height: BOX,
          transform: [
            {
              rotate: wave.interpolate({ inputRange, outputRange: linkAngles(i, scale).map((d) => `${d}deg`) }),
            },
          ],
        }}
      >
        <View
          style={{
            position: "absolute",
            left: (BOX - t) / 2,
            top: (BOX - t) / 2,
            width: length + t,
            height: t,
            borderRadius: t / 2,
            backgroundColor: outline ? LINE : tip ? DARK : FUR,
          }}
        />
        {chain(i + 1, outline)}
      </Animated.View>
    );
  };
  return (
    <View
      testID="momo-tail"
      style={[
        styles.root,
        {
          left: ROOT[0] * size - BOX / 2,
          top: ROOT[1] * size - BOX / 2,
          transform: [{ scale: size / (146 * SCALE) }],
        },
      ]}
    >
      {chain(0, true)}
      {chain(0, false)}
    </View>
  );
}

const styles = StyleSheet.create({ root: { position: "absolute", width: BOX, height: BOX } });
