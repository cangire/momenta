import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BadgeShape } from "@/components/badge-shape";
import { Pressable } from "@/components/pressable";
import { RepeatShape } from "@/components/repeat-badge";
import { SeasonSparks } from "@/components/season-sparks";
import { colors } from "@/constants/colors";
import { badgeName, badgeNeed } from "@/lib/badge-text";
import { badgesOf, getFinishesByYear, takeNewBadges, thisYear, type Badge } from "@/lib/badges";
import { onFinished } from "@/lib/finished-event";
import { success } from "@/lib/haptics";
import { useOwnSeason } from "@/lib/own-season";
import { getRepeats, repeatBadges, type RepeatBadge } from "@/lib/repeat-badges";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { SEASONS } from "@/lib/supporter-theme";

const SHOW_MS = 6000;

/**
 * Uygulama içi rozet kutlaması: bir şey bitirip yeni emoji açılınca üstte kısa bir kart. Bildirim gönderilmez.
 * Destekçide seçtiği mevsimin rengi ve emojileri de görünür.
 */
export function BadgeUnlock({ userId }: { userId: string }) {
  const [fresh, setFresh] = useState<(Badge | RepeatBadge)[]>([]);
  const insets = useSafeAreaInsets();
  const season = useOwnSeason();

  useEffect(() => {
    let cancelled = false;
    // Sırayla: iki kayıt art arda gelirse aynı rozet iki kez kutlanmasın.
    let queue = Promise.resolve();
    const check = () => {
      queue = queue
        .then(async () => {
          const [finishes, repeats] = await Promise.all([getFinishesByYear(userId), getRepeats(userId)]);
          if (!finishes) return;
          // Yalnızca bu yılınki kutlanır; eski bir tarihi düzeltmek kart çıkarmaz.
          const next = await takeNewBadges<Badge | RepeatBadge>(userId, [
            ...badgesOf(finishes, thisYear()),
            ...repeatBadges(repeats),
          ]);
          if (cancelled || next.length === 0) return;
          success();
          setFresh(next);
        })
        .catch((e) => logError(e, "badges.check"));
    };
    check();
    const stop = onFinished(check);
    return () => {
      cancelled = true;
      stop();
    };
  }, [userId]);

  useEffect(() => {
    if (fresh.length === 0) return;
    const timer = setTimeout(() => setFresh([]), SHOW_MS);
    return () => clearTimeout(timer);
  }, [fresh]);

  if (fresh.length === 0) return null;
  const last = fresh[fresh.length - 1];
  return (
    <View style={[styles.wrap, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Pressable
        onPress={() => {
          setFresh([]);
          router.push("/badges");
        }}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        style={[styles.card, season && { borderColor: SEASONS[season].line }]}
        testID="badge-unlock"
      >
        {season ? <SeasonSparks season={season} pop tint /> : null}
        {fresh.length > 1 ? (
          <Text style={styles.emoji}>
            {fresh
              .slice(-3)
              .map((b) => b.emoji)
              .join("")}
          </Text>
        ) : "times" in last ? (
          <RepeatShape badge={last} size={52} />
        ) : (
          <BadgeShape badge={last} size={52} />
        )}
        <View style={styles.flex}>
          <Text style={styles.title}>
            {fresh.length > 1
              ? t("badges.unlockedMany", { count: fresh.length })
              : "times" in last
                ? t("badges.repeat.unlocked")
                : t("badges.unlocked", { year: thisYear() })}
          </Text>
          <Text style={styles.text} numberOfLines={1}>
            {fresh.length > 1
              ? t("badges.see")
              : "times" in last
                ? `${last.name} · ${last.detail}`
                : `${badgeName(last)} · ${badgeNeed(last)}`}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  flex: { flex: 1, gap: 2 },
  emoji: { fontSize: 34 },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  text: { color: colors.textSoft, fontSize: 13 },
});
