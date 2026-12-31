import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SEASONS, type Season } from "@/lib/supporter-theme";

/** Destekçi profil başlığı: mevsimin rengi ve köşelerde soluk emojiler. Mevsim yoksa içerik olduğu gibi. */
export function SeasonCard({ season, children }: { season: Season | null; children: ReactNode }) {
  if (!season) return <>{children}</>;
  const { tint, line, emojis } = SEASONS[season];
  return (
    <View style={[styles.card, { backgroundColor: tint, borderColor: line }]} testID={`season-${season}`}>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={[styles.emoji, styles.one]}>{emojis[0]}</Text>
        <Text style={[styles.emoji, styles.two]}>{emojis[1]}</Text>
        <Text style={[styles.emoji, styles.three]}>{emojis[2]}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1, padding: 14, marginTop: 10, overflow: "hidden" },
  emoji: { position: "absolute", opacity: 0.35 },
  one: { fontSize: 44, right: -6, top: -8, transform: [{ rotate: "14deg" }] },
  two: { fontSize: 30, right: 46, bottom: -6, transform: [{ rotate: "-12deg" }] },
  three: { fontSize: 24, right: 8, bottom: 14, transform: [{ rotate: "8deg" }] },
});
