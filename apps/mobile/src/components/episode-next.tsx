import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType } from "@momenta/shared";
import { ActivityIndicator, StyleSheet, Text } from "react-native";

import { FinishedBanner } from "@/components/finished-banner";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** İlerleme kartının ortası: biten sezon / dizi kutusu ya da "Sonraki bölümü izledim" düğmesi. */
export function EpisodeNext({
  type,
  seasonDone,
  state,
  upcoming,
  read,
  pop,
  label,
  saving,
  atEnd,
  onNext,
  onFinish,
}: {
  type: MediaType;
  seasonDone: { title: string; sub: string } | null;
  /** allAired: son bölüm yayınlanmadan önce işaretlenmiş, dizi artık bitti. */
  state: "finished" | "caughtUp" | "allAired" | "next";
  /** Sıradaki bölümün günü. */
  upcoming: string | null;
  read: boolean;
  /** Az önce oldu: kutu sıçrayarak gelir. */
  pop: boolean;
  label: string;
  saving: boolean;
  atEnd: boolean;
  onNext: () => void;
  onFinish: () => void;
}) {
  return (
    <>
      {seasonDone ? <FinishedBanner {...seasonDone} pop={pop} type={type} /> : null}
      {state === "finished" ? (
        <FinishedBanner
          title={t("episodeProgress.finishedTitle")}
          sub={read ? null : (upcoming ?? t("episodeProgress.finished"))}
        />
      ) : state === "caughtUp" ? (
        <FinishedBanner title={t("episodeProgress.caughtUp")} sub={upcoming} pop={pop} type={type} />
      ) : state === "allAired" ? (
        <Pressable onPress={onFinish} disabled={saving} style={styles.next}>
          <Ionicons name="checkmark" size={18} color={colors.text} />
          <Text style={styles.nextText}>{t("episodeProgress.watchedAll")}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={onNext} disabled={saving || atEnd} style={[styles.next, atEnd && styles.nextOff]}>
          {saving ? (
            <ActivityIndicator color={colors.text} size="small" />
          ) : (
            <>
              <Ionicons name="checkmark" size={18} color={colors.text} />
              <Text style={styles.nextText}>{label}</Text>
            </>
          )}
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  next: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.accentFill,
    borderRadius: 12,
    paddingVertical: 11,
  },
  nextOff: { opacity: 0.4 },
  nextText: { color: colors.text, fontSize: 15, fontWeight: "800" },
});
