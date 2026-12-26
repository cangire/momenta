import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Modal, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

export interface ActionItem {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  destructive?: boolean;
}

/**
 * Basılı tutunca açılan alt menü (eser / anlık kutucukları): sayfaya girmeden paylaş, sabitle, düzenle, sil.
 * Sistem Alert'i Android'de en fazla 3 seçenek gösterdiği için kendi pencerimiz.
 */
export function ActionMenu({
  title,
  message,
  items,
  header,
  cancelLabel,
  onClose,
}: {
  title: string | null;
  /** Başlığın altında açıklama (ör. silmeden önce ne olacağı). */
  message?: string;
  items: ActionItem[];
  /** Satırların üstünde (ör. mesaj tepkileri). */
  header?: ReactNode;
  /** Verilmezse "Vazgeç". */
  cancelLabel?: string;
  onClose: () => void;
}) {
  return (
    <Modal visible={title !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false} onAccessibilityEscape={onClose}>
        <SafeAreaView edges={["bottom"]} style={styles.sheetWrap}>
          <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
            {title ? (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            ) : null}
            {message ? <Text style={styles.message}>{message}</Text> : null}
            {header}
            {items.map((i) => (
              <Pressable
                key={i.label}
                onPress={() => {
                  onClose();
                  i.onPress();
                }}
                style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
              >
                <Ionicons name={i.icon} size={20} color={i.destructive ? colors.danger : colors.text} />
                <Text style={[styles.itemText, i.destructive && { color: colors.danger }]}>{i.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={onClose} style={styles.cancel} accessibilityRole="button">
              <Text style={styles.cancelText}>{cancelLabel ?? t("common.cancel")}</Text>
            </Pressable>
          </Pressable>
        </SafeAreaView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheetWrap: { padding: 10 },
  sheet: { backgroundColor: colors.surface, borderRadius: 18, paddingVertical: 6, overflow: "hidden" },
  title: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  message: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  item: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 20 },
  itemText: { color: colors.text, fontSize: 16, fontWeight: "600" },
  cancel: {
    alignItems: "center",
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 4,
  },
  cancelText: { color: colors.textMuted, fontSize: 16, fontWeight: "700" },
});
