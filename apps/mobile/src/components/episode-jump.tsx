import { useState } from "react";
import { Modal, StyleSheet, Text, TextInput, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";

const digits = (v: string) => v.replace(/[^0-9]/g, "");

/**
 * "Kaldığın yeri yaz": uzun dizide tek tek ilerlemek yerine sezon ve bölüm numarası yazılır. Pencere ekranın üst
 * yarısında: sayfanın içinde açılınca klavye alanı kapatıyordu.
 */
export function EpisodeJump({
  season,
  episode,
  seasons,
  label,
  submitText,
  onSubmit,
  onClose,
}: {
  season: number;
  episode: number;
  /** Sezon başına bölüm sayısı; bilinmiyorsa null (sınır yok). Tek sezonda sezon sorulmaz. */
  seasons: number[] | null;
  /** Numaranın adı: "Bölüm", "Cilt"… */
  label: string;
  submitText: string;
  onSubmit: (season: number, episode: number) => void;
  onClose: () => void;
}) {
  const [s, setS] = useState(String(season));
  const [e, setE] = useState(episode ? String(episode) : "");
  const multi = !!seasons && seasons.length > 1;
  const sn = multi ? Number.parseInt(s, 10) : season;
  const en = Number.parseInt(e, 10);
  const seasonOk = !seasons || (sn >= 1 && sn <= seasons.length);
  const max = seasons && seasonOk ? seasons[sn - 1] || null : null;
  const problem =
    multi && s !== "" && !seasonOk
      ? t("episodeProgress.jumpSeasonMax", { count: seasons.length })
      : max && en > max
        ? t("episodeProgress.jumpMax", { count: max })
        : null;
  const ok = seasonOk && Number.isFinite(en) && !problem;
  const submit = () => ok && onSubmit(sn, en);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false} onAccessibilityEscape={onClose}>
        <Pressable style={styles.box} onPress={() => {}} accessible={false}>
          <Text style={styles.title}>{t("episodeProgress.jump")}</Text>
          <View style={styles.row}>
            {multi ? (
              <View style={styles.field}>
                <Text style={styles.label}>{t("episodeProgress.jumpSeason")}</Text>
                <TextInput
                  value={s}
                  onChangeText={(v) => setS(digits(v))}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  maxLength={3}
                  accessibilityLabel={t("episodeProgress.jumpSeason")}
                  style={styles.input}
                />
              </View>
            ) : null}
            <View style={styles.field}>
              <Text style={styles.label}>{max ? `${label} (1–${max})` : label}</Text>
              <TextInput
                value={e}
                onChangeText={(v) => setE(digits(v))}
                onSubmitEditing={submit}
                keyboardType="number-pad"
                returnKeyType="done"
                autoFocus
                selectTextOnFocus
                maxLength={5}
                accessibilityLabel={label}
                style={styles.input}
              />
            </View>
          </View>
          {problem ? <Text style={styles.problem}>{problem}</Text> : null}
          <Pressable
            onPress={submit}
            disabled={!ok}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ok }}
            style={[styles.submit, !ok && styles.off]}
          >
            <Text style={styles.submitText}>{submitText}</Text>
          </Pressable>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button">
            <Text style={styles.cancel}>{t("common.cancel")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 20 },
  box: {
    marginTop: "26%",
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    gap: 12,
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.surface,
  },
  title: { color: colors.text, fontSize: 17, fontFamily: fonts.display },
  row: { flexDirection: "row", gap: 10 },
  field: { flex: 1, gap: 4 },
  label: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  input: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 9,
  },
  problem: { color: colors.danger, fontSize: 13 },
  submit: { backgroundColor: colors.accentFill, borderRadius: 12, paddingVertical: 11, alignItems: "center" },
  off: { opacity: 0.4 },
  submitText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  cancel: { color: colors.textMuted, fontSize: 14, fontWeight: "700", textAlign: "center" },
});
