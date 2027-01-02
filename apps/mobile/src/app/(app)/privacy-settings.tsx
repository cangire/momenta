import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ErrorText } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import {
  getMyPrivateProfile,
  listFollowRequests,
  setCommentPermission,
  setPrivateAccount,
  type CommentPermission,
} from "@/lib/social";

/**
 * Gizlilik: gizli hesap (takip isteğe dönüşür, içerik yalnızca takipçilere), takip istekleri ve kimler yorum
 * yazabilir. Tek gönderi kilidi gönderi yazarken seçilir.
 */
export default function PrivacySettingsScreen() {
  const [value, setValue] = useState<CommentPermission | null>(null);
  const [isPrivate, setIsPrivate] = useState<boolean | null>(null);
  const [requestCount, setRequestCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getMyPrivateProfile()
        .then((p) => {
          if (cancelled) return;
          setValue(p?.comment_permission === "followers" ? "followers" : "everyone");
          setIsPrivate(p?.is_private === true);
        })
        .catch(() => {
          if (cancelled) return;
          setValue("everyone");
          setIsPrivate(false);
        });
      listFollowRequests()
        .then((r) => !cancelled && setRequestCount(r.length))
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, []),
  );

  async function applyPrivate(next: boolean) {
    setIsPrivate(next);
    setError(null);
    tap();
    try {
      await setPrivateAccount(next);
      if (!next) setRequestCount(0);
    } catch (e) {
      logError(e, "privacy.setPrivateAccount");
      setIsPrivate(!next);
      setError(t("privacy.saveFailed"));
    }
  }

  function togglePrivate(next: boolean) {
    // Gizliliği kapatmak bekleyen istekleri kabul eder: önce sor.
    if (!next && requestCount > 0) {
      Alert.alert(t("privacy.makePublicTitle"), t("privacy.makePublicBody", { count: requestCount }), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("privacy.makePublicConfirm"), onPress: () => applyPrivate(false) },
      ]);
      return;
    }
    void applyPrivate(next);
  }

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
        <Text style={styles.section}>{t("privacy.accountTitle")}</Text>
        <View style={styles.card}>
          <View style={styles.option}>
            <View style={styles.flex}>
              <Text style={styles.label}>{t("privacy.privateAccount")}</Text>
              <Text style={styles.hint}>{t("privacy.privateAccountHint")}</Text>
            </View>
            {isPrivate === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Switch testID="account-private" value={isPrivate} onValueChange={togglePrivate} />
            )}
          </View>
          {isPrivate || requestCount > 0 ? (
            <Pressable onPress={() => router.push("/follow-requests")} style={[styles.option, styles.divider]}>
              <View style={styles.flex}>
                <Text style={styles.label}>{t("followRequests.title")}</Text>
              </View>
              {requestCount > 0 ? <Text style={styles.badge}>{requestCount}</Text> : null}
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <Text style={[styles.section, styles.sectionGap]}>{t("privacy.commentsTitle")}</Text>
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
  content: { padding: 16, paddingTop: HEADER_SPACE + 10, gap: 12 },
  section: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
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
  sectionGap: { marginTop: 12 },
  badge: { color: colors.accent, fontSize: 15, fontWeight: "800" },
});
