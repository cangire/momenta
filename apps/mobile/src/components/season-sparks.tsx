import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { SEASONS, type Season } from "@/lib/supporter-theme";

const SPOTS = [
  { fontSize: 38, right: -4, top: -8 },
  { fontSize: 24, right: 42, bottom: -5 },
  { fontSize: 20, right: 76, top: -3 },
] as const;
/** Büyük kartta (yıl özeti) köşelere dağılır; ortadaki yazılara değmez. */
const BIG_SPOTS = [
  { fontSize: 84, right: -10, top: -10 },
  { fontSize: 52, left: -6, bottom: 8 },
  { fontSize: 44, left: 14, top: 14 },
] as const;
const ROTATE = ["14deg", "-12deg", "8deg"] as const;

interface Props {
  season: Season;
  /** Az önce oldu: emojiler sırayla sıçrayarak gelir. */
  pop?: boolean;
  /** Kendi zemini olan kartın üstüne mevsimin rengini de sürer. */
  tint?: boolean;
  big?: boolean;
}

/** Kutlama kutularında mevsimin soluk emojileri; içeriğin arkasında durur, ekran okuyucu atlar. */
export function SeasonSparks({ season, pop = false, tint = false, big = false }: Props) {
  const [scales] = useState(() => SPOTS.map(() => new Animated.Value(pop ? 0 : 1)));
  useEffect(() => {
    if (!pop) return;
    const springs = scales.map((s) =>
      Animated.spring(s, { toValue: 1, friction: 4, tension: 90, useNativeDriver: true }),
    );
    const run = Animated.stagger(110, springs);
    run.start();
    return () => run.stop();
  }, [pop, scales]);
  return (
    <View
      style={[StyleSheet.absoluteFill, tint && { backgroundColor: SEASONS[season].tint }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`sparks-${season}`}
    >
      {(big ? BIG_SPOTS : SPOTS).map((spot, i) => (
        <Animated.Text
          key={i}
          style={[styles.emoji, spot, { transform: [{ scale: scales[i] }, { rotate: ROTATE[i] }] }]}
        >
          {SEASONS[season].emojis[i]}
        </Animated.Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ emoji: { position: "absolute", opacity: 0.4 } });
