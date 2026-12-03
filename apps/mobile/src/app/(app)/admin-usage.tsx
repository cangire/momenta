import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AdminAiCosts } from "@/components/admin-ai-costs";
import { AdminProviderAlerts } from "@/components/admin-provider-alerts";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { getUsageStats, type UsageDay } from "@/lib/usage";

const COLS: { key: keyof UsageDay; label: () => string }[] = [
  { key: "opens", label: () => t("adminUsage.opens") },
  { key: "signups", label: () => t("adminUsage.signups") },
  { key: "library", label: () => t("adminUsage.library") },
  { key: "reviews", label: () => t("adminUsage.reviews") },
  { key: "memes", label: () => t("adminUsage.memes") },
  { key: "creations", label: () => t("adminUsage.creations") },
  { key: "lists", label: () => t("adminUsage.lists") },
  { key: "messages", label: () => t("adminUsage.messages") },
  { key: "follows", label: () => t("adminUsage.follows") },
  { key: "likes", label: () => t("adminUsage.likes") },
];

/** Yönetici: kişisel veri içermeyen günlük kullanım özeti (son 14 gün). */
export default function AdminUsageScreen() {
  const [rows, setRows] = useState<UsageDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getUsageStats(14)
        .then(setRows)
        .catch((e: Error) => setError(e.message));
    }, []),
  );

  const total = (k: keyof UsageDay) => (rows ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const week = rows?.slice(0, 7) ?? [];
  const weekOpens = week.reduce((s, r) => s + Number(r.opens), 0);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>{t("adminUsage.note")}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!rows && !error ? <ActivityIndicator color={colors.accent} /> : null}
        {rows ? (
          <>
            <View style={styles.tiles}>
              <Tile label={t("adminUsage.avgOpens")} value={Math.round(weekOpens / Math.max(week.length, 1))} />
              <Tile label={t("adminUsage.signups14")} value={total("signups")} />
              <Tile label={t("adminUsage.content14")} value={total("reviews") + total("memes") + total("creations")} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                <View style={styles.row}>
                  <Text style={[styles.cell, styles.dayCell, styles.head]}>{t("adminUsage.day")}</Text>
                  {COLS.map((c) => (
                    <Text key={c.key} style={[styles.cell, styles.head]}>
                      {c.label()}
                    </Text>
                  ))}
                </View>
                {rows.map((r) => (
                  <View key={r.day} style={styles.row}>
                    <Text style={[styles.cell, styles.dayCell]}>{r.day.slice(5)}</Text>
                    {COLS.map((c) => (
                      <Text key={c.key} style={styles.cell}>
                        {String(r[c.key])}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
            <Text style={styles.note}>
              {t("adminUsage.split", { ios: total("opens_ios"), android: total("opens_android"), en: total("opens_en") })}
            </Text>
          </>
        ) : null}
        <AdminProviderAlerts />
        <AdminAiCosts />
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingTop: 110, gap: 16 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  error: { color: colors.danger },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, padding: 12, borderRadius: 14, backgroundColor: colors.surface, gap: 4 },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: "800" },
  tileLabel: { color: colors.textMuted, fontSize: 12 },
  row: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.surface },
  cell: { width: 64, paddingVertical: 8, color: colors.text, fontSize: 13, textAlign: "right" },
  dayCell: { width: 52, textAlign: "left" },
  head: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
});
