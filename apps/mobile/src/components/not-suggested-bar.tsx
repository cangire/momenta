import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { dismissLast, loadNotSuggested, suggestAgain, useLastNotSuggested } from "@/lib/not-suggested";
import { logError, showError } from "@/lib/report-error";

const SHOW_MS = 6000;

/** Uygulama açılınca önerilmeyenleri okur; bir şey gizlenince altta kısa süre "Geri al" gösterir. */
export function NotSuggestedBar({ userId }: { userId: string }) {
  const last = useLastNotSuggested();
  const { bottom } = useSafeAreaInsets();

  useEffect(() => {
    loadNotSuggested(userId).catch((e) => logError(e, "notSuggested.load"));
  }, [userId]);

  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => dismissLast(last.id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [last]);

  if (!last) return null;
  return (
    <View style={[styles.bar, { bottom: bottom + 64 }]} accessibilityLiveRegion="polite">
      <Text style={styles.text} numberOfLines={2}>
        {t("notSuggested.hidden", { title: last.title })}
      </Text>
      <Pressable
        onPress={() =>
          suggestAgain(userId, last.id).catch((e) => showError(e, "notSuggested.undo", t("notSuggested.failed")))
        }
        hitSlop={12}
        accessibilityRole="button"
      >
        <Text style={styles.undo}>{t("notSuggested.undo")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 19 },
  undo: { color: colors.accent, fontSize: 14, fontWeight: "800" },
});
