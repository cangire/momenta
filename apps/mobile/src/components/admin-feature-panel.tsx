import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { onAdminAccessChange } from "@/lib/admin-access";
import { adminFeatureCreation } from "@/lib/ads";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

let adminCache: boolean | null = null;

// Kod girilince yetki değişir: bir sonraki açılışta yeniden sorulur.
onAdminAccessChange(() => {
  adminCache = null;
});

/** Oturumdaki kullanıcı yönetici mi (bir kez sorulur). */
export function useIsAdmin(): boolean {
  const [admin, setAdmin] = useState(adminCache ?? false);
  useEffect(() => {
    if (adminCache !== null) return;
    supabase.rpc("is_admin").then(({ data }) => {
      adminCache = data === true;
      setAdmin(adminCache);
    });
  }, []);
  return admin;
}

/** Yönetici: eseri ücretsiz öne çıkar (7 / 14 / 30 gün). Üreticiye bildirim gider. */
export function AdminFeaturePanel({ creationId }: { creationId: string }) {
  const admin = useIsAdmin();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (!admin) return null;

  async function feature(days: 7 | 14 | 30) {
    setBusy(true);
    setResult(null);
    try {
      await adminFeatureCreation(creationId, days);
      setResult({ ok: true, text: t("adminFeature.done", { days }) });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : t("adminFeature.failed") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="shield-checkmark" size={16} color={colors.accent} />
        <Text style={styles.title}>{t("adminFeature.title")}</Text>
      </View>
      <Text style={styles.lead}>{t("adminFeature.lead")}</Text>
      <View style={styles.row}>
        {([7, 14, 30] as const).map((d) => (
          <Pressable key={d} disabled={busy} onPress={() => feature(d)} style={[styles.chip, busy && { opacity: 0.5 }]}>
            <Text style={styles.chipText}>{t("adminMembers.days", { count: d })}</Text>
          </Pressable>
        ))}
      </View>
      {result ? <Text style={result.ok ? styles.ok : styles.err}>{result.text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: 16,
    padding: 12,
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  lead: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", gap: 8 },
  chip: { borderRadius: 999, backgroundColor: colors.accentFill, paddingHorizontal: 14, paddingVertical: 7 },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "800" },
  ok: { color: "#22C55E", fontSize: 13 },
  err: { color: colors.danger, fontSize: 13 },
});
