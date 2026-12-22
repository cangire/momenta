import Ionicons from "@expo/vector-icons/Ionicons";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { WEB_SITE_LABEL, WEB_SITE_URL } from "@/constants/site";
import { t } from "@/lib/i18n";

/** Web: dosya sürüklenirken ekranın üstünde "bırak" katmanı. */
export function FileDropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={styles.overlay} pointerEvents="none">
      <View style={styles.box}>
        <Ionicons name="cloud-upload-outline" size={40} color={colors.accent} />
        <Text style={styles.text}>{t("common.fileDrop.overlay")}</Text>
      </View>
    </View>
  );
}

/**
 * "Dosya seç"in altında ipucu. Web'de sürükle-bırak; telefonda dışa aktarma dosyası çoğunlukla bilgisayarda olduğu için
 * aynı hesapla web sürümünden aktarılabileceği (adrese dokununca açılır).
 */
export function FileDropHint() {
  if (Platform.OS === "web") return <Text style={styles.hint}>{t("common.fileDrop.hint")}</Text>;
  return (
    <Text style={styles.hint}>
      {t("common.fileDrop.webHintA")}
      <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(WEB_SITE_URL)}>
        {WEB_SITE_LABEL}
      </Text>
      {t("common.fileDrop.webHintB")}
    </Text>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(43,13,20,0.88)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  box: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 32,
    paddingHorizontal: 48,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.accent,
  },
  text: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 8, lineHeight: 19 },
  link: { color: colors.accent, fontWeight: "600" },
});
