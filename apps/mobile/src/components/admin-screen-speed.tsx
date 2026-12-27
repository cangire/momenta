import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { t, type TKey } from "@/lib/i18n";
import { screenSpeeds } from "@/lib/open-time";
import type { UsageEvent } from "@/lib/usage";

/** Yönetici: ekranların içeriği son 7 günde ne kadar sürede geldi (kimliksiz sayaçtan). */
export function AdminScreenSpeed({ events }: { events: UsageEvent[] }) {
  const speeds = screenSpeeds(events);
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{t("adminUsage.speedTitle")}</Text>
      <Text style={styles.note}>{t(speeds.length ? "adminUsage.speedNote" : "adminUsage.speedEmpty")}</Text>
      {speeds.map((s) => (
        <View key={s.screen} style={styles.row}>
          <Text style={styles.name}>{t(`adminUsage.speedScreens.${s.screen}` as TKey)}</Text>
          <Text style={styles.half}>
            {s.half === null
              ? t("adminUsage.speedOver", { s: 6 })
              : t("adminUsage.speedUnder", { s: (s.half / 1000).toLocaleString() })}
          </Text>
          <Text style={[styles.slow, s.slowPercent >= 10 && { color: colors.danger }]}>
            {t("adminUsage.speedSlow", { percent: s.slowPercent, count: s.total })}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  name: { flex: 1, color: colors.text, fontSize: 13 },
  half: { color: colors.text, fontSize: 13, fontWeight: "700" },
  slow: { color: colors.textMuted, fontSize: 12, minWidth: 110, textAlign: "right" },
});
