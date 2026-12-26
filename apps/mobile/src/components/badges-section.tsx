import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { badgeName, badgeNeed } from "@/lib/badge-text";
import { badgesOf, topBadges } from "@/lib/badges";
import { t } from "@/lib/i18n";
import type { LibraryStatRow } from "@/lib/profile";

/** Profildeki rozetler: her konunun en yükseği. Başkasının profilinde rozet yoksa bölüm hiç görünmez. */
export function BadgesSection({ stats, own = false }: { stats: LibraryStatRow[]; own?: boolean }) {
  const top = topBadges(badgesOf(stats));
  if (top.length === 0 && !own) return null;
  return (
    <View style={styles.box} testID="badges-section">
      <View style={styles.head}>
        <Text style={styles.title}>{t("badges.title")}</Text>
        {own ? (
          <Link href="/badges" asChild>
            <Pressable hitSlop={8} accessibilityRole="link">
              <Text style={styles.all}>{t("profile.all")}</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
      {top.length === 0 ? <Text style={styles.empty}>{t("badges.empty")}</Text> : null}
      <View style={styles.row}>
        {top.map((b) => (
          <View key={b.id} style={styles.badge} accessible accessibilityLabel={`${badgeName(b)}, ${badgeNeed(b)}`}>
            <Text style={styles.emoji}>{b.emoji}</Text>
            <Text style={styles.name} numberOfLines={2}>
              {badgeName(b)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 24, gap: 10 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  empty: { color: colors.textMuted, fontSize: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  badge: { width: "25%", alignItems: "center", gap: 4, paddingHorizontal: 4 },
  emoji: { fontSize: 32 },
  name: { color: colors.textSoft, fontSize: 12, fontWeight: "600", textAlign: "center" },
});
