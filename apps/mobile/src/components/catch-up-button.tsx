import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";

/** "Güncele gel: 1180. bölüm" / "Hepsini izledim": geride kalanı tek dokunuşla son bölüme getirir. */
export function CatchUpButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={[styles.button, busy && styles.off]}
      testID="catch-up"
    >
      <Ionicons name="play-forward" size={18} color={colors.accent} />
      <Text style={styles.text}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  off: { opacity: 0.4 },
  text: { flexShrink: 1, color: colors.text, fontSize: 15, fontWeight: "800", textAlign: "center" },
});
