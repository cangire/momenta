import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";

export interface FilterOption {
  key: string;
  label: string;
  count: number;
}

/**
 * Kütüphane süzgeci: tek düğme, basınca seçenekler. Tür çipleri eskiden durum ve sıralamanın sağındaydı; dar ekranda
 * tamamen dışarıda kalıyor, kaydırılacağı da anlaşılmıyordu. İlk seçenek "hepsi" sayılır.
 */
export function FilterButton({
  title,
  icon,
  options,
  value,
  onChange,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  options: FilterOption[];
  value: string;
  onChange: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = value !== options[0]?.key;
  const label = active ? (options.find((o) => o.key === value)?.label ?? title) : title;
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.chip, active && styles.chipOn]}
        accessibilityRole="button"
        accessibilityLabel={active ? `${title}: ${label}` : title}
      >
        <Ionicons name={icon} size={15} color={colors.text} />
        <Text style={[styles.chipText, active && styles.chipTextOn]}>{label}</Text>
        <Ionicons name="chevron-down" size={14} color={active ? colors.text : colors.textMuted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessible={false} onAccessibilityEscape={close}>
          <SafeAreaView edges={["bottom"]} style={styles.sheet}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <ScrollView>
              {options.map((o) => (
                <Pressable
                  key={o.key}
                  onPress={() => {
                    close();
                    onChange(o.key);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: o.key === value }}
                  style={styles.row}
                >
                  <Text style={[styles.rowText, o.key === value && styles.rowTextOn]}>{o.label}</Text>
                  <Text style={styles.count}>{o.count}</Text>
                  {o.key === value ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </SafeAreaView>
        </Pressable>
      </Modal>
    </>
  );
}

/** Sıralama: dokununca iki seçenek arasında geçer. */
export function SortButton({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.chip}
      accessibilityRole="button"
      accessibilityLabel={hint}
      testID="library-sort"
    >
      <Ionicons name="swap-vertical" size={15} color={colors.text} />
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textSoft, fontSize: 14, fontWeight: "600" },
  chipTextOn: { color: colors.text },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: {
    maxHeight: "80%",
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  rowText: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "600" },
  rowTextOn: { color: colors.accent },
  count: { color: colors.textMuted, fontSize: 14 },
});
