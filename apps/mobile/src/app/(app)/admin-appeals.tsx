import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { withAdminGate } from "@/components/admin-gate";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

interface Appeal {
  id: string;
  created_at: string;
  reason: string;
  username: string;
  target_type: string;
  action: string;
  ai_reason: string | null;
  snapshot: Record<string, unknown> | null;
  logged_at: string;
}

function actionLabel(a: string): string {
  return a === "removed" || a === "unlinked" || a === "spoiler" ? t(`adminAppeals.action.${a}`) : a;
}

/** Kaç gün önce (itirazın beklediği süre). */
function daysSince(iso: string): number {
  return Math.floor((Date.now() - Date.parse(iso)) / 86400000);
}

function snapshotText(s: Record<string, unknown> | null): string {
  if (!s) return "";
  const parts = [s.title, s.top_text, s.bottom_text, s.body, s.description].filter((x) => typeof x === "string");
  return (parts as string[]).join(" · ").slice(0, 400);
}

/**
 * Yönetici: yapay zekâ kararlarına yapılan itirazlar (en eski önce). Kabul edilirse içerik geri gelir; kişiye sonuç
 * bildirilir. Hedef: bir hafta içinde karar.
 */
function AdminAppealsScreen() {
  const [items, setItems] = useState<Appeal[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    supabase.rpc("admin_appeals").then(({ data, error: e }) => {
      if (e) setError(e.message);
      setItems((data as Appeal[]) ?? []);
    });
  }, []);
  useFocusEffect(load);

  async function decide(a: Appeal, accept: boolean) {
    setBusy(a.id);
    setError(null);
    const { error: e } = await supabase.rpc("admin_decide_appeal", {
      p_id: a.id,
      p_accept: accept,
      p_note: notes[a.id] ?? null,
    });
    setBusy(null);
    if (e) setError(e.message);
    load();
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <ErrorText>{error}</ErrorText>
        {items === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>{t("adminAppeals.empty")}</Text>
        ) : (
          items.map((a) => {
            const days = daysSince(a.created_at);
            const image = typeof a.snapshot?.image_url === "string" ? (a.snapshot.image_url as string) : null;
            return (
              <View key={a.id} style={styles.card}>
                <Text style={styles.title}>
                  @{a.username} · {a.target_type} · {actionLabel(a.action)}
                </Text>
                <Text style={[styles.meta, days >= 5 && styles.late]}>
                  {days === 0 ? t("adminAppeals.appealedToday") : t("adminAppeals.appealedDaysAgo", { days })}
                  {days >= 5 ? t("adminAppeals.expiring") : ""}
                </Text>
                {image ? <Image source={image} style={styles.image} contentFit="contain" /> : null}
                {snapshotText(a.snapshot) ? <Text style={styles.body}>“{snapshotText(a.snapshot)}”</Text> : null}
                {a.ai_reason ? (
                  <Text style={styles.meta}>{t("adminAppeals.aiReason", { reason: a.ai_reason })}</Text>
                ) : null}
                <Text style={styles.appeal}>{t("adminAppeals.appealReason", { reason: a.reason })}</Text>
                <TextField
                  placeholder={t("adminAppeals.notePlaceholder")}
                  value={notes[a.id] ?? ""}
                  onChangeText={(v) => setNotes((n) => ({ ...n, [a.id]: v }))}
                  maxLength={300}
                />
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Button title={t("adminAppeals.accept")} onPress={() => decide(a, true)} loading={busy === a.id} />
                  </View>
                  <View style={styles.flex}>
                    <Button
                      title={t("adminAppeals.reject")}
                      variant="ghost"
                      onPress={() => decide(a, false)}
                      loading={busy === a.id}
                    />
                  </View>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default withAdminGate(AdminAppealsScreen);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 12 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 30 },
  card: { gap: 8, padding: 14, borderRadius: 14, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  late: { color: colors.danger, fontWeight: "700" },
  image: { width: "100%", height: 180, borderRadius: 10, backgroundColor: colors.bg },
  body: { color: colors.textSoft, fontSize: 13, fontStyle: "italic" },
  appeal: { color: colors.text, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
});
