import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { getCommentPermission, setCommentPermission, type CommentPermission } from "@/lib/social";

/** Gizlilik: kimler yorum yazabilir (herkes / yalnızca takipçilerim). Tek gönderi kilidi gönderi yazarken seçilir. */
export default function PrivacySettingsScreen() {
  const [value, setValue] = useState<CommentPermission | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCommentPermission()
      .then((v) => !cancelled && setValue(v))
      .catch(() => !cancelled && setValue("everyone"));
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose(next: CommentPermission) {
    if (next === value) return;
    const prev = value;
    setValue(next);
    setError(null);
    tap();
    try {
      await setCommentPermission(next);
    } catch (e) {
      logError(e, "privacy.setCommentPermission");
      setValue(prev);
      setError(t("privacy.saveFailed"));
    }
  }

  const options: { key: CommentPermission; label: string; hint: string }[] = [
    { key: "everyone", label: t("privacy.everyone"), hint: t("privacy.everyoneHint") },
    { key: "followers", label: t("privacy.followers"), hint: t("privacy.followersHint") },
  ];

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.section}>{t("privacy.commentsTitle")}</Text>
        {value === null ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <View style={styles.card}>
            {options.map((o, i) => (
              <Pressable
                key={o.key}
                onPress={() => choose(o.key)}
                style={[styles.option, i > 0 && styles.divider]}
                accessibilityRole="radio"
                accessibilityState={{ selected: value === o.key }}
              >
                <View style={styles.flex}>
                  <Text style={styles.label}>{o.label}</Text>
                  <Text style={styles.hint}>{o.hint}</Text>
                </View>
                <Ionicons
                  name={value === o.key ? "radio-button-on" : "radio-button-off"}
                  size={22}
                  color={value === o.key ? colors.accent : colors.textMuted}
                />
              </Pressable>
            ))}
          </View>
        )}
        <ErrorText>{error}</ErrorText>
        <Text style={styles.note}>{t("privacy.postsNote")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingTop: 110, gap: 12 },
  section: { color: colors.textMuted, fontSize: 13, fontWeight: "700", textTransform: "uppercase" },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  option: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1, gap: 3 },
  label: { color: colors.text, fontSize: 15, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
});
