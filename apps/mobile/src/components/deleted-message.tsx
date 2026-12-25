import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Silinen mesajın balonunda içerik yerine duran iz. */
export function DeletedMessage() {
  return (
    <View style={styles.row}>
      <Ionicons name="ban-outline" size={14} color={colors.text} style={styles.dim} />
      <Text style={[styles.text, styles.dim]}>{t("chatDelete.deleted")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { color: colors.text, fontSize: 14, fontStyle: "italic", flexShrink: 1 },
  dim: { opacity: 0.75 },
});
