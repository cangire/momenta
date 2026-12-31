import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Platform } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Ekranın başlığındaki soru işareti: rehberi o ekranın konusunda açar. */
export function HelpButton({ topic }: { topic: string }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/guide", params: { topic } })}
      hitSlop={12}
      // Web başlığı sağda boşluk bırakmaz; telefonda sistem bırakır.
      style={Platform.OS === "web" ? { marginRight: 16 } : undefined}
      accessibilityRole="button"
      accessibilityLabel={t("guideDemo.help")}
    >
      <Ionicons name="help-circle-outline" size={24} color={colors.text} />
    </Pressable>
  );
}
