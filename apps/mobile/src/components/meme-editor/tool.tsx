import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { styles } from "./styles";

/** Gelişmiş editör kilidi: Üretici üyeliğine yönlendirir. */
export function ProLock() {
  return (
    <Pressable onPress={() => router.push("/membership")} style={styles.lock} hitSlop={6}>
      <Ionicons name="lock-closed" size={12} color={colors.accent} />
      <Text style={styles.lockText}>{t("editor.pro")}</Text>
    </Pressable>
  );
}

export function Tool({
  icon,
  label,
  onPress,
  danger = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tool, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.text} />
      <Text style={[styles.toolText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}
