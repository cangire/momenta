import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BadgeShape, SUPPORTER_EMOJI } from "@/components/badge-shape";
import { Pressable } from "@/components/pressable";
import { RepeatBadges } from "@/components/repeat-badge";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { badgeName, badgeNeed } from "@/lib/badge-text";
import { BADGE_GROUPS, badgesOf, badgeYears, getFinishesByYear, thisYear, type YearFinish } from "@/lib/badges";
import { getRepeats, repeatBadges, type Repeat } from "@/lib/repeat-badges";
import { t } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";

/** Bütün rozetler: açılmayanlar "?" görünür, altında ne gerektiği yazar. Gelecek yılınkiler sır. */
export default function BadgesScreen() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const [finishes, setFinishes] = useState<YearFinish[] | null>(null);
  const [repeats, setRepeats] = useState<Repeat[]>([]);
  const [picked, setPicked] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      getFinishesByYear(userId).then((f) => !cancelled && setFinishes((old) => f ?? old ?? []));
      getRepeats(userId).then((r) => !cancelled && setRepeats(r));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (!finishes) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  const years = badgeYears(finishes, thisYear());
  const year = picked ?? years[0];
  const badges = badgesOf(finishes, year);
  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("badges.lead")}</Text>
        {years.length > 1 ? (
          <View style={styles.years}>
            {years.map((y) => (
              <Pressable
                key={y}
                onPress={() => setPicked(y)}
                style={[styles.year, y === year && styles.yearOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: y === year }}
              >
                <Text style={[styles.yearText, y === year && styles.yearTextOn]}>{y}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {profile?.is_supporter && year === years[0] ? (
          <View style={styles.group}>
            <Text style={styles.groupTitle}>{t("membership.supporter")}</Text>
            <View style={styles.row}>
              <View style={styles.badge} accessible accessibilityLabel={t("membership.supporter")}>
                <BadgeShape badge={{ year, emoji: SUPPORTER_EMOJI, earned: true }} />
                <Text style={styles.name}>{t("badges.thanks")}</Text>
              </View>
            </View>
          </View>
        ) : null}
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
                    <BadgeShape badge={b} />
                    <Text style={[styles.name, !b.earned && styles.need]} numberOfLines={2}>
                      {b.earned ? badgeName(b) : badgeNeed(b)}
                    </Text>
                  </View>
                ))}
            </View>
          </View>
        ))}
        <View style={styles.group}>
          <Text style={styles.groupTitle}>{t("badges.repeat.section")}</Text>
          <Text style={styles.lead}>{t("badges.repeat.lead")}</Text>
          <RepeatBadges badges={repeatBadges(repeats)} />
        </View>
        {year === years[0] ? <Text style={styles.next}>{t("badges.next", { year: year + 1 })}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 48, gap: 24 },
  lead: { color: colors.textMuted, fontSize: 14 },
  years: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  year: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  yearOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  yearText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  yearTextOn: { color: colors.text },
  group: { gap: 12 },
  groupTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  row: { flexDirection: "row" },
  badge: { width: "25%", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  next: { color: colors.textMuted, fontSize: 14, textAlign: "center" },
  name: { color: colors.text, fontSize: 12, fontWeight: "700", textAlign: "center" },
  need: { color: colors.textMuted, fontWeight: "500" },
});
