import type Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "react-native";

// Zemin hep siyah: gündüz görünümünde de gece renkleri.
import { ReactionButton } from "@/components/reaction-button";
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
    <ReactionButton
      effect="check"
      active={on}
      icon={icon}
      size={26}
      color={on ? colors.accent : colors.text}
      onPress={onPress}
      style={styles.action}
      hitSlop={4}
    >
      <Text style={styles.actionText} numberOfLines={1}>
        {label}
      </Text>
    </ReactionButton>
  );
}
