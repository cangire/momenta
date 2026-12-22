import Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "react-native";

// Zemin hep siyah: gündüz görünümünde de gece renkleri.
import { Pressable } from "@/components/pressable";
import { night as colors } from "@/constants/colors";

import { styles } from "./styles";

export function Action({
  icon,
  label,
  onPress,
  on = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  on?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} hitSlop={4}>
      <Ionicons name={icon} size={26} color={on ? colors.accent : colors.text} />
      <Text style={styles.actionText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
