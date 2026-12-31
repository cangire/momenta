import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";

export interface FilterOption<T extends string> {
  key: T;
  label: string;
  count?: number;
  icon?: keyof typeof Ionicons.glyphMap;
}

/** Bu sayıya kadar seçenek düğme olarak görünür; fazlası tek düğmenin açtığı pencerede. */
const INLINE_MAX = 5;

/**
 * Süzgeç satırı: yana kaydırma yok. Az seçenek alt satıra geçerek hepsi görünür; çok seçenek (ör. 13 içerik türü)
 * `FilterPicker` ile tek pencerede. İlk seçenek "Hepsi"dir. `leading`: satırın başındaki diğer düğmeler.
 */
export function FilterChoice<T extends string>({
  title,
  options,
  value,
  onChange,
  leading,
}: {
  title: string;
  options: FilterOption<T>[];
  value: T;
  onChange: (key: T) => void;
  leading?: ReactNode;
}) {
  return (
    <View style={styles.row}>
      {leading}
      {options.length > INLINE_MAX ? (
        <FilterPicker title={title} options={options} value={value} onChange={onChange} />
      ) : (
        options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key}
              onPress={() => onChange(o.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.chip, on && styles.on]}
            >
              <Text style={[styles.text, on && styles.textOn]}>
                {o.label}
                {o.count === undefined ? "" : ` ${o.count}`}
              </Text>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

/** Açılır süzgeç düğmesi: seçiliyken seçimin adını yazar; dokununca bütün seçenekler tek pencerede. */
export function FilterPicker<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  /** Pencere başlığı; "Hepsi" seçiliyken düğmede de bu yazar. */
  title: string;
  options: FilterOption<T>[];
  value: T;
  onChange: (key: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.key === value);
  const filtered = !!selected && selected !== options[0];
  const close = () => setOpen(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={selected ? `${title}: ${selected.label}` : title}
        accessibilityState={{ expanded: open }}
        style={[styles.chip, filtered && styles.on]}
      >
        <Text style={[styles.text, filtered && styles.textOn]} numberOfLines={1}>
          {filtered ? selected.label : title}
        </Text>
        <Ionicons name="chevron-down" size={14} color={filtered ? colors.text : colors.textMuted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessible={false} onAccessibilityEscape={close}>
          {/* Pencerenin boş yerine dokunmak kapatmasın. */}
          <Pressable style={styles.sheet} onPress={() => {}} accessible={false} feedback={false}>
            <Text style={styles.title}>{title}</Text>
            <ScrollView contentContainerStyle={styles.grid}>
              {options.map((o) => {
                const on = o.key === value;
                return (
                  <Pressable
                    key={o.key}
                    onPress={() => {
                      onChange(o.key);
                      close();
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.cell, on && styles.on]}
                  >
                    {o.icon ? <Ionicons name={o.icon} size={18} color={on ? colors.text : colors.accent} /> : null}
                    <Text style={styles.cellText} numberOfLines={2}>
                      {o.label}
                    </Text>
                    {o.count === undefined ? null : <Text style={[styles.count, on && styles.textOn]}>{o.count}</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 36,
    maxWidth: "100%",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  on: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  text: { color: colors.textMuted, fontSize: 14, fontWeight: "600", flexShrink: 1 },
  textOn: { color: colors.text },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: {
    maxHeight: "80%",
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 40 },
  cell: {
    flexBasis: "47%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cellText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "600" },
  count: { color: colors.textMuted, fontSize: 13 },
});
