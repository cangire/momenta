import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** 1-10 puan seçici. Seçili puana tekrar basmak `null` gönderir (puanı siler). */
export function RatingPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <View style={styles.row}>
      {RATINGS.map((r) => {
        const filled = value !== null && r <= value;
        return (
          <Pressable
            key={r}
            onPress={() => onChange(value === r ? null : r)}
            style={[styles.dot, filled && styles.dotFilled]}
            accessibilityLabel={t("ratingPicker.label", { rating: r })}
          >
            <Text style={[styles.text, filled && styles.textFilled]}>{r}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between" },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  dotFilled: { backgroundColor: "#FBBF24", borderColor: "#FBBF24" },
  text: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  textFilled: { color: "#1A1A1A" },
});
