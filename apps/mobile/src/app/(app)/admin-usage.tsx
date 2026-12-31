import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AdminAiCosts } from "@/components/admin-ai-costs";
import { AdminProviderAlerts } from "@/components/admin-provider-alerts";
import { AdminScreenSpeed } from "@/components/admin-screen-speed";
import { withAdminGate } from "@/components/admin-gate";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { getUsageEvents, getUsageStats, type UsageDay, type UsageEvent } from "@/lib/usage";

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
function AdminUsageScreen() {
  const [rows, setRows] = useState<UsageDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<UsageEvent[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      getUsageStats(14)
        .then(setRows)
        .catch((e: Error) => setError(e.message));
      getUsageEvents(7)
        .then(setEvents)
        .catch((e: Error) => setError(e.message));
    }, []),
  );

  // Açılış süreleri ayrı bölümde özetlenir.
  const counted = (events ?? []).filter((e) => !e.event.startsWith("open:"));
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
            <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false}>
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
        {events ? (
          <View style={styles.events}>
            <Text style={styles.sectionTitle}>{t("adminUsage.eventsTitle")}</Text>
            <Text style={styles.note}>{t("adminUsage.eventsNote")}</Text>
            {counted.length === 0 ? <Text style={styles.note}>{t("adminUsage.eventsEmpty")}</Text> : null}
            {counted.slice(0, 40).map((e) => (
              <View key={e.event} style={styles.eventRow}>
                <Text style={styles.eventName} numberOfLines={1}>
                  {e.event}
                </Text>
                <Text style={styles.eventSplit}>
                  {e.ios} / {e.android} / {e.web}
                </Text>
                <Text style={styles.eventTotal}>{e.total}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {events ? <AdminScreenSpeed events={events} /> : null}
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

export default withAdminGate(AdminUsageScreen);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingTop: HEADER_SPACE + 10, gap: 16 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  error: { color: colors.danger },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, padding: 12, borderRadius: 14, backgroundColor: colors.surface, gap: 4 },
  tileValue: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  tileLabel: { color: colors.textMuted, fontSize: 12 },
  row: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.surface },
  cell: { width: 64, paddingVertical: 8, color: colors.text, fontSize: 13, textAlign: "right" },
  dayCell: { width: 52, textAlign: "left" },
  head: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  events: { gap: 6 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  eventRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  eventName: { flex: 1, color: colors.text, fontSize: 13 },
  eventSplit: { color: colors.textMuted, fontSize: 12 },
  eventTotal: { width: 56, color: colors.text, fontSize: 13, fontWeight: "700", textAlign: "right" },
});
