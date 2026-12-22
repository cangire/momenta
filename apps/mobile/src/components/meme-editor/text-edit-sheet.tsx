import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput } from "react-native";

// Zemin hep siyah: gündüz görünümünde de gece renkleri.
import { Pressable } from "@/components/pressable";
import { night as colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/**
 * Tuvaldeki yazıya / balona dokununca açılan yazı kutusu: ekranın ortasında, klavye hazır. Aşağıdaki panele inmeden
 * yazı değişir. Boş bırakılırsa çağıran katmanı siler (`onClose(true)`).
 */
export function TextEditSheet({
  value,
  onChange,
  onClose,
  maxLength,
}: {
  value: string;
  onChange: (v: string) => void;
  onClose: (empty: boolean) => void;
  maxLength: number;
}) {
  const close = () => onClose(value.trim().length === 0);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t("common.done")} />
        <Pressable onPress={close} style={styles.done} hitSlop={10} accessibilityRole="button">
          <Text style={styles.doneText}>{t("common.done")}</Text>
        </Pressable>
        <TextInput
          value={value}
          onChangeText={onChange}
          autoFocus
          selectTextOnFocus
          multiline
          maxLength={maxLength}
          placeholder={t("memeNew.text")}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          testID="text-edit-input"
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "center", padding: 24 },
  done: { position: "absolute", top: 60, right: 20, paddingVertical: 6, paddingHorizontal: 14 },
  doneText: { color: colors.text, fontSize: 17, fontWeight: "800" },
  input: { color: "#fff", fontSize: 30, fontWeight: "800", textAlign: "center", minHeight: 60 },
});
