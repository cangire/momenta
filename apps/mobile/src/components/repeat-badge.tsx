import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import type { RepeatBadge } from "@/lib/repeat-badges";

/** Basamağın rengi: bakır, gümüş, altın, elmas. */
const RINGS = ["#D08B5B", "#C3CBD6", "#F5B941", "#67E8F9"] as const;

/** Tekrar rozeti: plak gibi iç içe halkalar, altında "×5". Yılın rozetlerinden ayrı durur, her yıl aynıdır. */
export function RepeatShape({
  badge,
  size = 60,
}: {
  badge: Pick<RepeatBadge, "emoji" | "level" | "times">;
  size?: number;
}) {
  const ring = RINGS[badge.level];
  const circle = (d: number) => ({ width: d, height: d, borderRadius: d / 2, borderColor: ring });
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View style={[styles.ring, circle(size), { borderWidth: 2, backgroundColor: `${ring}26` }]} />
      <View style={[styles.ring, styles.inner, circle(size * 0.82)]} />
      <Text style={{ fontSize: size * 0.4 }}>{badge.emoji}</Text>
      <View style={[styles.count, { backgroundColor: ring }]}>
        <Text style={styles.countText}>×{badge.times}</Text>
      </View>
    </View>
  );
}

/** Rozetler yan yana dörder; dokununca içeriğe gider. */
export function RepeatBadges({ badges, size }: { badges: RepeatBadge[]; size?: number }) {
  return (
    <View style={styles.row}>
      {badges.map((b) => (
        <Link key={b.id} href={{ pathname: "/media/[id]", params: { id: b.mediaId } }} asChild>
          <Pressable style={styles.cell} accessibilityRole="link" accessibilityLabel={`${b.name}, ${b.detail}`}>
            <View style={styles.badge}>
              <RepeatShape badge={b} size={size} />
              <Text style={styles.name} numberOfLines={2}>
                {b.name}
              </Text>
              <Text style={styles.detail} numberOfLines={2}>
                {b.title}
              </Text>
            </View>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", borderWidth: 1 },
  inner: { opacity: 0.45 },
  count: { position: "absolute", bottom: -5, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  countText: { color: "#111827", fontSize: 11, fontWeight: "800" },
  row: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
  cell: { width: "25%" },
  badge: { alignItems: "center", gap: 4, paddingHorizontal: 4 },
  name: { color: colors.text, fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 5 },
  detail: { color: colors.textMuted, fontSize: 11, textAlign: "center" },
});
