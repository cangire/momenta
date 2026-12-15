import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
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

/** Web: "Dosya seç"in altında sürükle-bırak ipucu; telefonda gösterilmez. */
export function FileDropHint() {
  if (Platform.OS !== "web") return null;
  return <Text style={styles.hint}>{t("common.fileDrop.hint")}</Text>;
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(14,14,18,0.85)",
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
  text: { color: colors.text, fontSize: 18, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 8 },
});
