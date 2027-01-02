import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { HEADER_SPACE } from "@/constants/layout";

export type SettingsRow = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  href?: Href;
  onPress?: () => void;
  danger?: boolean;
};

/** Ayarlar sayfasının gövdesi: her grup ayrı kart. `footer` en alta, kartların dışına konur. */
export function SettingsPage({ groups, footer }: { groups: SettingsRow[][]; footer?: ReactNode }) {
  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {groups
          .filter((rows) => rows.length > 0)
          .map((rows) => (
            <View key={rows[0].icon} style={styles.card}>
              {rows.map((r, i) => (
                <Pressable
                  key={r.label}
                  accessibilityRole="button"
                  onPress={r.onPress ?? (r.href ? () => router.push(r.href!) : undefined)}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.6 }]}
                >
                  <Ionicons name={r.icon} size={20} color={r.danger ? colors.danger : colors.textSoft} />
                  <View style={styles.flex}>
                    <Text style={[styles.label, r.danger && styles.danger]}>{r.label}</Text>
                    {r.hint ? <Text style={styles.hint}>{r.hint}</Text> : null}
                  </View>
                  {r.danger ? null : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
                </Pressable>
              ))}
            </View>
          ))}
        {footer}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Alttan açılan pencere; dışına dokununca kapanır. */
export function SettingsSheet(props: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { visible, title, onClose, children } = props;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false} onAccessibilityEscape={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
          <Text style={styles.sheetTitle}>{title}</Text>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Tek seçimlik pencere: tema, dil, içerik adları. */
export function ChoiceSheet<T extends string>(props: {
  visible: boolean;
  title: string;
  hint?: string;
  options: { key: T; label: string; hint?: string }[];
  selected: T;
  onPick: (key: T) => void;
  onClose: () => void;
}) {
  const { visible, title, hint, options, selected, onPick, onClose } = props;
  return (
    <SettingsSheet visible={visible} title={title} onClose={onClose}>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <View style={styles.card}>
        {options.map((o, i) => (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected === o.key }}
            onPress={() => {
              onClose();
              onPick(o.key);
            }}
            style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.6 }]}
          >
            <View style={styles.flex}>
              <Text style={styles.label}>{o.label}</Text>
              {o.hint ? <Text style={styles.hint}>{o.hint}</Text> : null}
            </View>
            {selected === o.key ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
          </Pressable>
        ))}
      </View>
    </SettingsSheet>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 22, paddingBottom: 40 },
  card: { backgroundColor: colors.surface, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
  label: { color: colors.text, fontSize: 15, fontWeight: "600" },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  danger: { color: colors.danger },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
    gap: 12,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
});
