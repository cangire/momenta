import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { BadgeShape, SUPPORTER_EMOJI } from "@/components/badge-shape";
import { Pressable } from "@/components/pressable";
import { RepeatBadges } from "@/components/repeat-badge";
import { colors } from "@/constants/colors";
import { badgeName, badgeNeed } from "@/lib/badge-text";
import { badgesOf, badgeYears, getFinishesByYear, thisYear, topBadges, type YearFinish } from "@/lib/badges";
import { getRepeats, repeatBadges, type Repeat } from "@/lib/repeat-badges";
import { t } from "@/lib/i18n";

/**
 * Profildeki rozetler: bu yıl her konunun en yükseği. Yılbaşında liste boş kalmasın diye bu yıl henüz rozet yoksa
 * son rozetli yıl gösterilir. Altında en çok tekrarladıkları (en çok 4). Başkasının profilinde hiç rozet yoksa bölüm görünmez.
 */
export function BadgesSection({
  userId,
  own = false,
  supporter = false,
}: {
  userId: string;
  own?: boolean;
  /** Destekçiye ayrı rozet (💛). */
  supporter?: boolean;
}) {
  const [state, setState] = useState<{ userId: string; finishes: YearFinish[] | null; repeats: Repeat[] } | null>(null);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getFinishesByYear(userId), getRepeats(userId)]).then(
        ([finishes, repeats]) => !cancelled && setState({ userId, finishes, repeats }),
      );
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );
  const finishes = state?.userId === userId ? state.finishes : null;
  if (!finishes) return null;
  const years = badgeYears(finishes, thisYear());
  const shown = years.map((year) => ({ year, top: topBadges(badgesOf(finishes, year)) }));
  const { year, top } = shown.find((x) => x.top.length > 0) ?? shown[0];
  const again = repeatBadges(state?.repeats ?? []).slice(0, 4);
  if (top.length === 0 && again.length === 0 && !own && !supporter) return null;
  return (
    <View style={styles.box} testID="badges-section">
      <View style={styles.head}>
        <Text style={styles.title}>
          {top.length === 0 && again.length > 0 ? t("badges.title") : t("badges.yearTitle", { year })}
        </Text>
        {own ? (
          <Link href="/badges" asChild>
            <Pressable hitSlop={8} accessibilityRole="link">
              <Text style={styles.all}>{t("profile.all")}</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
      {top.length === 0 && again.length === 0 && !supporter ? (
        <Text style={styles.empty}>{t("badges.empty")}</Text>
      ) : null}
      <View style={styles.row}>
        {supporter ? (
          <View style={styles.badge} accessible accessibilityLabel={t("membership.supporter")}>
            <BadgeShape badge={{ year, emoji: SUPPORTER_EMOJI, earned: true }} size={56} />
            <Text style={styles.name}>{t("membership.supporter")}</Text>
          </View>
        ) : null}
        {top.map((b) => (
          <View key={b.id} style={styles.badge} accessible accessibilityLabel={`${badgeName(b)}, ${badgeNeed(b)}`}>
            <BadgeShape badge={b} size={56} />
            <Text style={styles.name} numberOfLines={2}>
              {badgeName(b)}
            </Text>
          </View>
        ))}
      </View>
      {again.length > 0 ? (
        <>
          <Text style={styles.sub}>{t("badges.repeat.section")}</Text>
          <RepeatBadges badges={again} size={56} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 24, gap: 10 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  sub: { color: colors.textSoft, fontSize: 14, fontWeight: "700", marginTop: 6 },
  empty: { color: colors.textMuted, fontSize: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  badge: { width: "25%", alignItems: "center", gap: 4, paddingHorizontal: 4 },
  name: { color: colors.textSoft, fontSize: 12, fontWeight: "600", textAlign: "center" },
});
