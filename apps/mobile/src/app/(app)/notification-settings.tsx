import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { getMyPrivateProfile } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

type GroupKey =
  | "messages"
  | "group"
  | "voice"
  | "social"
  | "follow"
  | "creation"
  | "release"
  | "video"
  | "concert"
  | "price"
  | "list"
  | "suggestion"
  | "promo";

/** Ayar satırı (metinler notificationSettings.groups.<key> altında) → kapsadığı bildirim türleri (sunucudaki notifications.kind). */
const GROUPS: { key: GroupKey; icon: keyof typeof Ionicons.glyphMap; kinds: string[] }[] = [
  {
    key: "messages",
    icon: "paper-plane-outline",
    kinds: ["message", "recommendation"],
  },
  {
    key: "group",
    icon: "chatbubbles-outline",
    kinds: ["group"],
  },
  {
    key: "voice",
    icon: "call-outline",
    kinds: ["voice"],
  },
  {
    key: "social",
    icon: "heart-outline",
    kinds: ["like", "reply", "comment", "repost"],
  },
  {
    key: "follow",
    icon: "person-add-outline",
    kinds: ["follow"],
  },
  {
    key: "creation",
    icon: "color-palette-outline",
    kinds: ["creation"],
  },
  {
    key: "release",
    icon: "sparkles-outline",
    kinds: ["release"],
  },
  // Takip edilen YouTube kanallarının yeni videoları (çıkışlardan ayrı kapatılabilir).
  { key: "video", icon: "logo-youtube", kinds: ["video"] },
  { key: "concert", icon: "ticket-outline", kinds: ["concert"] },
  {
    key: "price",
    icon: "pricetag-outline",
    kinds: ["price"],
  },
  { key: "list", icon: "list-outline", kinds: ["list"] },
  { key: "suggestion", icon: "sparkles-outline", kinds: ["suggestion"] },
  {
    key: "promo",
    icon: "megaphone-outline",
    kinds: ["promo"],
  },
];

/**
 * Bildirim ayarları: türüne göre push'u aç / kapat. Kapatılanlar telefona gelmez ama uygulamadaki bildirim listesinde
 * görünmeye devam eder. Moderasyon ve hesap bildirimleri kapatılamaz.
 */
export default function NotificationSettingsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [muted, setMuted] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getMyPrivateProfile()
      .then((p) => active && setMuted(new Set(p?.muted_push ?? [])))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  async function toggle(kinds: string[], on: boolean) {
    if (!muted) return;
    const next = new Set(muted);
    for (const k of kinds) {
      if (on) next.delete(k);
      else next.add(k);
    }
    const prev = muted;
    setMuted(next);
    setError(null);
    const { error: e } = await supabase.rpc("set_muted_push", { p_kinds: [...next] });
    if (e) {
      setMuted(prev);
      setError(t("notificationSettings.saveFailed"));
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("notificationSettings.lead")}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {muted === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : (
          <View style={styles.card}>
            {GROUPS.map((g, i) => {
              const on = !g.kinds.every((k) => muted.has(k));
              return (
                <View key={g.key} style={[styles.row, i > 0 && styles.rowBorder]}>
                  <Ionicons name={g.icon} size={20} color={colors.accent} />
                  <View style={styles.flex}>
                    <Text style={styles.label}>{t(`notificationSettings.groups.${g.key}.label`)}</Text>
                    <Text style={styles.hint}>{t(`notificationSettings.groups.${g.key}.hint`)}</Text>
                  </View>
                  <Switch testID={`push-${g.key}`} value={on} onValueChange={(v) => toggle(g.kinds, v)} trackColor={{ true: colors.accent, false: colors.border }} />
                </View>
              );
            })}
          </View>
        )}
        <Text style={styles.note}>{t("notificationSettings.note")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 14 },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 13 },
  spinner: { marginTop: 30 },
  card: { borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
  label: { color: colors.text, fontSize: 15, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
