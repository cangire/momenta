import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType } from "@momenta/shared";
import { useState } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";

export const TYPE_ICONS: Record<MediaType, keyof typeof Ionicons.glyphMap> = {
  movie: "film-outline",
  tv: "tv-outline",
  anime: "sparkles-outline",
  manga: "albums-outline",
  novel: "library-outline",
  game: "game-controller-outline",
  book: "book-outline",
  comic: "chatbubbles-outline",
  article: "document-text-outline",
  music: "musical-notes-outline",
  podcast: "mic-outline",
  audiobook: "headset-outline",
  youtube: "logo-youtube",
};

/**
 * İçerik türü seçici: tek düğme ("Film ▾"), basınca iki sütunlu pencerede bütün türler. Yana kayan uzun satırın yerine;
 * son seçilen tür hatırlandığı için çoğu zaman kapalı durur.
 */
export function TypePicker({
  types,
  value,
  onChange,
}: {
  types: MediaType[];
  value: MediaType;
  onChange: (type: MediaType) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = mediaTypeLabels()[value];
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={t("discover.chooseType", { type: label })}
      >
        <Ionicons name={TYPE_ICONS[value] ?? "apps-outline"} size={18} color={colors.text} />
        <Text style={styles.buttonText}>{label}</Text>
        <Ionicons name="chevron-down" size={16} color={colors.textSoft} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessible={false}>
          <SafeAreaView edges={["bottom"]} style={styles.sheetWrap}>
            <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
              <Text style={styles.title}>{t("discover.typeTitle")}</Text>
              <View style={styles.grid}>
                {types.map((x) => {
                  const on = x === value;
                  return (
                    <Pressable
                      key={x}
                      onPress={() => {
                        setOpen(false);
                        if (!on) onChange(x);
                      }}
                      style={({ pressed }) => [styles.cell, on && styles.cellOn, pressed && { opacity: 0.6 }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Ionicons
                        name={TYPE_ICONS[x] ?? "apps-outline"}
                        size={19}
                        color={on ? colors.text : colors.textSoft}
                      />
                      <Text style={[styles.cellText, on && styles.cellTextOn]} numberOfLines={1}>
                        {mediaTypeLabels()[x]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>
          </SafeAreaView>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: colors.accentFill,
  },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheetWrap: { padding: 10 },
  sheet: { backgroundColor: colors.surface, borderRadius: 18, padding: 12 },
  title: { color: colors.textMuted, fontSize: 13, fontWeight: "700", textAlign: "center", paddingBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: {
    flexBasis: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cellOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  cellText: { color: colors.textSoft, fontSize: 15, fontWeight: "700", flexShrink: 1 },
  cellTextOn: { color: colors.text },
});
