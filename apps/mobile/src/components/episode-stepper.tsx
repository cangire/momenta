import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** İlerleme satırı: − / bulunulan yer / +. Yere dokununca numara yazılır. */
export function EpisodeStepper({
  place,
  of,
  busy,
  canBack,
  canForward,
  onBack,
  onForward,
  onType,
}: {
  place: string;
  /** "/ 24 bölüm" */
  of: string | null;
  busy: boolean;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onType: () => void;
}) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.a11y.decrease")}
        onPress={onBack}
        disabled={busy || !canBack}
        hitSlop={8}
        style={styles.stepper}
      >
        <Ionicons name="remove" size={20} color={canBack ? colors.text : colors.border} />
      </Pressable>
      <Pressable
        style={styles.position}
        disabled={busy}
        accessibilityRole="button"
        accessibilityHint={t("episodeProgress.typeHint")}
        onPress={onType}
        hitSlop={6}
      >
        <Text style={styles.positionText}>{place}</Text>
        {of ? <Text style={styles.of}>{of}</Text> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.a11y.increase")}
        onPress={onForward}
        disabled={busy || !canForward}
        hitSlop={8}
        style={styles.stepper}
      >
        <Ionicons name="add" size={20} color={canForward ? colors.text : colors.border} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  position: { flex: 1, alignItems: "center" },
  positionText: { color: colors.text, fontSize: 17, fontWeight: "800" },
  of: { color: colors.textMuted, fontSize: 12 },
});
