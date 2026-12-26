import { StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors } from "@/constants/colors";
import { shapeOf, type Badge, type BadgeShapeName } from "@/lib/badges";

/** Destekçi rozeti; bitirilenlerden bağımsız, yılın çerçevesinde durur. */
export const SUPPORTER_EMOJI = "💛";

/** Rozet: yılın çerçevesi içinde emojisi. Açılmamışsa ne olduğu gösterilmez, "?" durur. */
export function BadgeShape({ badge, size = 60 }: { badge: Pick<Badge, "year" | "emoji" | "earned">; size?: number }) {
  const { year, emoji, earned } = badge;
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View style={[styles.frame, frame(shapeOf(year), size), earned && styles.on]} />
      <Text style={[{ fontSize: size * 0.45 }, !earned && styles.unknown]}>{earned ? emoji : "?"}</Text>
    </View>
  );
}

function frame(shape: BadgeShapeName, size: number): ViewStyle {
  const big = size / 2;
  const small = size / 7;
  const full = { width: size, height: size };
  switch (shape) {
    case "circle":
      return { ...full, borderRadius: big };
    case "shield":
      return {
        ...full,
        borderTopLeftRadius: small,
        borderTopRightRadius: small,
        borderBottomLeftRadius: big,
        borderBottomRightRadius: big,
      };
    case "gem":
      return { width: size * 0.78, height: size * 0.78, borderRadius: small, transform: [{ rotate: "45deg" }] };
    case "arch":
      return {
        ...full,
        borderTopLeftRadius: big,
        borderTopRightRadius: big,
        borderBottomLeftRadius: small,
        borderBottomRightRadius: small,
      };
    case "leaf":
      return {
        ...full,
        borderTopLeftRadius: big,
        borderBottomRightRadius: big,
        borderTopRightRadius: small,
        borderBottomLeftRadius: small,
      };
  }
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center" },
  frame: { position: "absolute", borderWidth: 1, borderColor: colors.border },
  on: { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 2 },
  unknown: { color: colors.textMuted, fontWeight: "700" },
});
