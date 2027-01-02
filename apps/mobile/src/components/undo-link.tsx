import { StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** "Geri al (2. sezon 8. bölüm)": büyük atlamadan önceki yere döner. */
export function UndoLink({ at, busy, onPress }: { at: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={busy} hitSlop={8} accessibilityRole="button">
      <Text style={styles.undo}>{t("episodeProgress.undoCatchUp", { at })}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  undo: { color: colors.accent, fontSize: 14, fontWeight: "700", textAlign: "center" },
});
