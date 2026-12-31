import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Alert, StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { reportAiOutput, type AiFeature } from "@/lib/feedback";
import { t } from "@/lib/i18n";

/**
 * Yapay zekâ çıktısının altında "Bildir" bağlantısı. Google Play, yapay zekâyla içerik üreten uygulamalarda
 * kullanıcının uygunsuz çıktıyı uygulama içinden bildirebilmesini ister. Android'de uyarı en çok 3 düğme alır.
 */
export function AiReportButton({ feature, output }: { feature: AiFeature; output: string }) {
  const [sent, setSent] = useState(false);

  function send(reason: string) {
    reportAiOutput(feature, reason, output)
      .then(() => {
        setSent(true);
        Alert.alert(t("aiReport.thanks"), t("aiReport.thanksBody"));
      })
      .catch(() => Alert.alert(t("aiReport.failed")));
  }

  function open() {
    Alert.alert(t("aiReport.title"), t("aiReport.body"), [
      { text: t("aiReport.offensive"), onPress: () => send("offensive") },
      { text: t("aiReport.wrong"), onPress: () => send("wrong") },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  }

  return (
    <Pressable onPress={sent ? undefined : open} hitSlop={8} style={styles.row}>
      <Ionicons name={sent ? "checkmark" : "flag-outline"} size={13} color={colors.textMuted} />
      <Text style={styles.text}>{t(sent ? "aiReport.sent" : "aiReport.button")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingVertical: 4 },
  text: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
});
