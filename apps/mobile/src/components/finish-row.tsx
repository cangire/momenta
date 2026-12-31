import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { DateField } from "@/components/date-field";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { finishAgain, finishVerb, getFinish, setFinishedOn, undoFinishAgain, type Finish } from "@/lib/finish";
import { tap } from "@/lib/haptics";
import { formatDate, t } from "@/lib/i18n";

const dayText = (iso: string | null) =>
  iso
    ? formatDate(new Date(`${iso}T12:00:00`), { day: "numeric", month: "short", year: "numeric" })
    : t("finishRow.unknown");

/** Bitirilen içerikte: ne zaman bitirildi (düzeltilebilir), kaçıncı kez ve "Tekrar izledim / okudum". */
export function FinishRow({
  userId,
  mediaId,
  type,
  syncKey,
  onChange,
}: {
  userId: string;
  mediaId: string;
  type: MediaType;
  syncKey: number;
  onChange?: () => void;
}) {
  const [finish, setFinish] = useState<Finish | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getFinish(userId, mediaId).then((f) => !cancelled && setFinish(f));
    return () => {
      cancelled = true;
    };
  }, [userId, mediaId, syncKey]);

  if (!finish) return null;

  async function run(action: () => Promise<void>) {
    if (saving) return;
    tap();
    setSaving(true);
    setError(false);
    try {
      await action();
      setFinish(await getFinish(userId, mediaId));
      onChange?.();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  const times = finish.past.length + 1;
  return (
    <View style={styles.block} testID="finish-row">
      <Text style={styles.label}>{t("finishRow.when")}</Text>
      <DateField
        // Web'de alan ilk değeriyle açılır; tarih değişince yeniden kurulur.
        key={finish.on ?? "none"}
        value={finish.on ?? ""}
        placeholder={t("finishRow.unknown")}
        maximumDate={new Date()}
        onChange={(iso) => (iso || null) !== finish.on && run(() => setFinishedOn(userId, mediaId, iso || null))}
      />
      {finish.past.length > 0 ? (
        <Text style={styles.past}>
          {t("finishRow.times", { count: times, dates: [...finish.past].reverse().map(dayText).join(", ") })}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          onPress={() => run(() => finishAgain(mediaId))}
          disabled={saving}
          accessibilityRole="button"
          hitSlop={6}
          style={[styles.again, saving && styles.off]}
        >
          <Ionicons name="repeat" size={16} color={colors.accent} />
          <Text style={styles.againText}>{t(`finishRow.again.${finishVerb(type)}`)}</Text>
        </Pressable>
        {finish.past.length > 0 ? (
          <Pressable
            onPress={() => run(() => undoFinishAgain(mediaId))}
            disabled={saving}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.undo}>{t("finishRow.undo")}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{t("libraryControls.saveFailed")}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8, marginTop: 6 },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  past: { color: colors.textMuted, fontSize: 13 },
  actions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 16 },
  again: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  off: { opacity: 0.5 },
  againText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  undo: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  error: { color: colors.danger, fontSize: 13 },
});
