import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, StyleSheet, Text, View } from "react-native";

import { TextField } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { themeMode } from "@/lib/theme";
import { isoToTr, parseTrDate } from "@/lib/community";
import { dateLocale, formatDate, t } from "@/lib/i18n";

const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromIso = (iso: string) => new Date(`${iso}T12:00:00`);

/**
 * Tarih seçici: dokununca takvim açılır (iOS'ta alttan pencere, Android'de sistem penceresi).
 * Web'de yazarak (GG.AA.YYYY). Değer "YYYY-AA-GG" ya da boş.
 */
export function DateField({
  value,
  onChange,
  placeholder = t("dateField.pick"),
  maximumDate,
}: {
  value: string;
  onChange: (iso: string) => void;
  placeholder?: string;
  /** Sonrası seçilemez (ör. bitirme tarihi en geç bugün). */
  maximumDate?: Date;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => (value ? fromIso(value) : new Date()));
  const [webText, setWebText] = useState(isoToTr(value || null));

  if (Platform.OS === "web") {
    return (
      <TextField
        placeholder={t("dateField.format")}
        value={webText}
        onChangeText={(text) => {
          setWebText(text);
          const iso = parseTrDate(text);
          if (iso !== null) onChange(iso);
        }}
        maxLength={10}
      />
    );
  }

  function show() {
    const start = value ? fromIso(value) : new Date();
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: start,
        mode: "date",
        maximumDate,
        onChange: (event, date) => {
          if (event.type === "set" && date) onChange(toIso(date));
        },
      });
      return;
    }
    setDraft(start);
    setOpen(true);
  }

  return (
    <>
      <Pressable
        onPress={show}
        style={({ pressed }) => [styles.field, pressed && { opacity: 0.7 }]}
        // Alan tek öğe olarak okunur: içteki "Temizle" düğmesi VoiceOver'da eylem olarak sunulur.
        accessibilityActions={value ? [{ name: "clear", label: t("dateField.clear") }] : undefined}
        onAccessibilityAction={(ev) => ev.nativeEvent.actionName === "clear" && onChange("")}
      >
        <Ionicons name="calendar-outline" size={18} color={value ? colors.accent : colors.textMuted} />
        <Text style={[styles.text, !value && styles.placeholder]} numberOfLines={1}>
          {value ? formatDate(fromIso(value), { day: "numeric", month: "long", year: "numeric" }) : placeholder}
        </Text>
        {value ? (
          <Pressable onPress={() => onChange("")} hitSlop={10} accessibilityLabel={t("dateField.clear")}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Pressable>

      {/* iOS: takvim alttan açılan pencerede; "Tamam" ile seçilir. */}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessible={false}
          onAccessibilityEscape={() => setOpen(false)}
        >
          <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
            <View style={styles.sheetHeader}>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Text style={styles.cancel}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  onChange(toIso(draft));
                  setOpen(false);
                }}
                hitSlop={8}
              >
                <Text style={styles.done}>{t("common.ok")}</Text>
              </Pressable>
            </View>
            <DateTimePicker
              value={draft}
              mode="date"
              maximumDate={maximumDate}
              display="inline"
              locale={dateLocale()}
              themeVariant={themeMode === "day" ? "light" : "dark"}
              accentColor={colors.accent}
              onChange={(_, date) => date && setDraft(date)}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  text: { flex: 1, color: colors.text, fontSize: 15 },
  placeholder: { color: colors.textMuted },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 34,
  },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  cancel: { color: colors.textMuted, fontSize: 16, fontWeight: "600" },
  done: { color: colors.accent, fontSize: 16, fontWeight: "800" },
});
