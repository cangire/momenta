import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Bir şey hazırlanan ekranların başındaki "Nasıl yapılır?": rehberi o konuda açar, yazılanlar yerinde kalır. */
export function HowToLink({ topic }: { topic: string }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/guide", params: { topic } })}
      hitSlop={10}
      style={styles.link}
      accessibilityRole="button"
    >
      <Ionicons name="play-circle" size={18} color={colors.accent} />
      <Text style={styles.text}>{t("guideDemo.howTo")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", gap: 5 },
  text: { color: colors.accent, fontSize: 14, fontWeight: "700" },
});
