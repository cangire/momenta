import { StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors } from "@/constants/colors";
import { FIRST_BADGE_YEAR, shapeOf, type Badge, type BadgeShapeName } from "@/lib/badges";

/** Destekçi rozeti; bitirilenlerden bağımsız, yılın çerçevesinde durur. */
export const SUPPORTER_EMOJI = "💛";

/** Yılın çerçeve rengi. Tasarım 5, renk 6 yılda bir döndüğü için aynı görünüş 30 yıl tekrarlanmaz. */
const RINGS = ["#8B5CF6", "#F5B941", "#2DD4BF", "#FB7185", "#A3E635", "#60A5FA"] as const;
export const ringOf = (year: number): string => RINGS[Math.max(0, year - FIRST_BADGE_YEAR) % RINGS.length];

/**
 * Rozet: yılın tasarımı (şekil, renk, dolgu, iç çizgi, süs) içinde emojisi. Açılmamışsa ne olduğu gösterilmez:
 * boş çerçevede "?" durur, süsler de açılınca görünür.
 */
export function BadgeShape({ badge, size = 60 }: { badge: Pick<Badge, "year" | "emoji" | "earned">; size?: number }) {
  const { year, emoji, earned } = badge;
  const shape = shapeOf(year);
  const ring = ringOf(year);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={[
          styles.frame,
          frame(shape, size),
          earned && { backgroundColor: `${ring}26`, borderColor: ring, borderWidth: 2 },
        ]}
      />
      {earned ? <Ornament shape={shape} ring={ring} size={size} /> : null}
      <Text style={[{ fontSize: size * 0.42 }, !earned && styles.unknown]}>{earned ? emoji : "?"}</Text>
    </View>
  );
}

/** Yılın süsü; rozetin adı zaten okunduğu için ekran okuyucuya ayrıca söylenmez. */
function Ornament({ shape, ring, size }: { shape: BadgeShapeName; ring: string; size: number }) {
  const inner = <View style={[styles.frame, styles.inner, frame(shape, size - 10), { borderColor: ring }]} />;
  const dot = (key: string, at: ViewStyle, d = size / 9) => (
    <View key={key} style={[styles.abs, { width: d, height: d, borderRadius: d / 2, backgroundColor: ring }, at]} />
  );
  const mid = size / 2 - size / 18;
  switch (shape) {
    // Madalya: tepesinde ve dibinde küçük mühür.
    case "circle":
      return <>{[dot("t", { top: -size / 18, left: mid }), dot("b", { bottom: -size / 18, left: mid })]}</>;
    // Arma: çift çizgi ve tepede yıldız.
    case "shield":
      return (
        <>
          {inner}
          <View style={[styles.abs, styles.crest, { top: -size * 0.15 }]}>
            <Text style={{ color: ring, fontSize: size * 0.27, lineHeight: size * 0.3 }}>★</Text>
          </View>
        </>
      );
    // Mücevher: iç içe iki elmas, dört köşede ışıltı.
    case "gem":
      return (
        <>
          {inner}
          {[
            dot("t", { top: -size / 18, left: mid }),
            dot("b", { bottom: -size / 18, left: mid }),
            dot("l", { left: -size / 18, top: mid }),
            dot("r", { right: -size / 18, top: mid }),
          ]}
        </>
      );
    // Kapı: çift kemer ve altında basamak.
    case "arch":
      return (
        <>
          {inner}
          <View
            style={[styles.abs, { bottom: -3, left: -4, right: -4, height: 6, borderRadius: 3, backgroundColor: ring }]}
          />
        </>
      );
    // Yaprak: iki ucunda çiy damlası.
    case "leaf":
      return <>{[dot("a", { top: 0, right: 0 }, size / 5), dot("b", { bottom: 0, left: 0 }, size / 5)]}</>;
  }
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
  inner: { opacity: 0.5 },
  abs: { position: "absolute" },
  crest: { left: 0, right: 0, alignItems: "center" },
  unknown: { color: colors.textMuted, fontWeight: "700" },
});
