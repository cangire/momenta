import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Uzun listelerin köşesinde: başa dön (`up`) ya da sohbette son mesaja dön (`down`). */
export function ScrollButton({
  to,
  visible,
  onPress,
  label,
}: {
  to: "up" | "down";
  visible: boolean;
  onPress: () => void;
  /** Okun yanında yazı ("Yeni mesaj"). */
  label?: string;
}) {
  if (!visible) return null;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.button, to === "up" ? styles.up : styles.down]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label ?? t(to === "up" ? "common.toTop" : "common.toLatest")}
    >
      <Ionicons name={to === "up" ? "arrow-up" : "arrow-down"} size={20} color={colors.text} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minWidth: 44,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  up: { bottom: 28 },
  down: { bottom: 10 },
  label: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
