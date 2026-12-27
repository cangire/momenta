import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** İlerleme kartının ikincil düğmeleri, yan yana: "2. sezonu bitirdim" ve "Kaldığın yeri yaz". */
export function EpisodeShortcuts({
  season,
  busy,
  onSeasonDone,
  onType,
}: {
  season: number;
  busy: boolean;
  /** Yoksa düğme çıkmaz (son sezon, tek bölüm kalmış ya da sonraki sezon yayınlanmamış). */
  onSeasonDone: (() => void) | null;
  onType: () => void;
}) {
  return (
    <View style={styles.row}>
      {onSeasonDone ? (
        <Pressable onPress={onSeasonDone} disabled={busy} style={styles.button} accessibilityRole="button">
          <Ionicons name="checkmark-done" size={16} color={colors.text} />
          <Text style={styles.text}>{t("episodeProgress.finishSeason", { n: season })}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={onType} style={styles.button} accessibilityRole="button">
        <Ionicons name="create-outline" size={16} color={colors.text} />
        <Text style={styles.text}>{t("episodeProgress.jump")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // Dar ekranda ya da büyük yazıda alt alta geçer.
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  text: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
