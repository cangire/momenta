import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

interface Alert {
  provider: string;
  day: string;
  status: number;
}

/** Yönetici: veri kaynağı erişim uyarıları (401 / 403; anahtar iptali, kota ya da izin sorunu), son 30 gün. */
export function AdminProviderAlerts() {
  const [rows, setRows] = useState<Alert[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      supabase.rpc("admin_provider_alerts").then(({ data }) => setRows((data as Alert[]) ?? []));
    }, []),
  );
  if (!rows) return null;
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{t("adminProviders.title")}</Text>
      {rows.length === 0 ? (
        <View style={styles.line}>
          <Ionicons name="checkmark-circle" size={16} color={colors.ok} />
          <Text style={styles.ok}>{t("adminProviders.none")}</Text>
        </View>
      ) : (
        rows.map((r) => (
          <View key={`${r.provider}-${r.day}`} style={styles.line}>
            <Ionicons name="warning" size={16} color={colors.danger} />
            <Text style={styles.name}>{r.provider}</Text>
            <Text style={styles.meta}>
              {r.status} · {r.day}
            </Text>
          </View>
        ))
      )}
      <Text style={styles.note}>{t("adminProviders.note")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  ok: { color: colors.text, fontSize: 13 },
  name: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
