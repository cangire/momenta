import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { badgeName, badgeNeed } from "@/lib/badge-text";
import { BADGE_GROUPS, badgesOf, type Badge } from "@/lib/badges";
import { t } from "@/lib/i18n";
import { getLibraryStats } from "@/lib/profile";
import { logError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

/** Bütün rozetler: açılanlar renkli, sıradakiler soluk ve altında ne gerektiği yazar. */
export default function BadgesScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [badges, setBadges] = useState<Badge[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      getLibraryStats(userId)
        .then((s) => !cancelled && setBadges(badgesOf(s)))
        .catch((e) => {
          logError(e, "badges.load");
          if (!cancelled) setBadges((b) => b ?? badgesOf([]));
        });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (!badges) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("badges.lead")}</Text>
        {BADGE_GROUPS.map((g) => (
          <View key={g.key} style={styles.group}>
            <Text style={styles.groupTitle}>{t(`badges.groups.${g.key}`)}</Text>
            <View style={styles.row}>
              {badges
                .filter((b) => b.group === g.key)
                .map((b) => (
                  <View
                    key={b.id}
                    style={styles.badge}
                    accessible
                    accessibilityLabel={`${b.earned ? badgeName(b) : t("badges.locked")}, ${badgeNeed(b)}`}
                  >
                    <View style={[styles.circle, b.earned && styles.circleOn]}>
                      <Text style={[styles.emoji, !b.earned && styles.off]}>{b.emoji}</Text>
                    </View>
                    <Text style={[styles.name, !b.earned && styles.need]} numberOfLines={2}>
                      {b.earned ? badgeName(b) : badgeNeed(b)}
                    </Text>
                  </View>
                ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 48, gap: 24 },
  lead: { color: colors.textMuted, fontSize: 14 },
  group: { gap: 12 },
  groupTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  row: { flexDirection: "row" },
  badge: { width: "25%", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  circle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  circleOn: { backgroundColor: colors.surface, borderColor: colors.accent },
  emoji: { fontSize: 28 },
  off: { opacity: 0.25 },
  name: { color: colors.text, fontSize: 12, fontWeight: "700", textAlign: "center" },
  need: { color: colors.textMuted, fontWeight: "500" },
});
