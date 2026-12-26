import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DateField } from "@/components/date-field";
import { Button, ErrorText, TextField } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { type Concert, type ConcertArtist, deleteConcert, saveConcert } from "@/lib/concerts";
import { t } from "@/lib/i18n";
import { registerForPush } from "@/lib/push";
import { useAuth } from "@/providers/auth-provider";

/**
 * Konser ekle / düzenle. `artist` verilirse (sanatçı sayfası) ad sabittir; verilmezse (takvim) elle yazılır.
 * Silme ikinci dokunuşla onaylanır: açık pencerenin üstüne ayrı bir onay penceresi iOS'ta açılmıyor.
 */
export function ConcertSheet({
  artist,
  concert,
  day: startDay,
  onClose,
}: {
  artist?: ConcertArtist;
  concert?: Concert;
  /** Takvimde seçili gün. */
  day?: string;
  onClose: (changed: boolean) => void;
}) {
  const fixed = concert?.personId ? concert : artist;
  const [name, setName] = useState(concert?.artist ?? artist?.artist ?? "");
  const [day, setDay] = useState(concert?.day ?? startDay ?? "");
  const [venue, setVenue] = useState(concert?.venue ?? "");
  const [remind, setRemind] = useState(concert?.remind ?? false);
  const [denied, setDenied] = useState(false);
  const userId = useAuth().session?.user.id;
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggleRemind(on: boolean) {
    setRemind(on);
    setDenied(false);
    // Telefonda izin kapalıysa bildirim gelmez: sessiz kalmak yerine söyle.
    if (on && userId) setDenied((await registerForPush(userId)) === "denied");
  }

  async function run(work: () => Promise<void>, failed: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      onClose(true);
    } catch {
      setError(failed);
      setBusy(false);
    }
  }

  function save() {
    if (!name.trim()) return setError(t("concert.artistRequired"));
    if (!day) return setError(t("concert.dayRequired"));
    return run(
      () =>
        saveConcert({
          id: concert?.id,
          personId: fixed?.personId ?? null,
          photoUrl: fixed?.photoUrl ?? null,
          artist: name,
          day,
          venue,
          remind,
        }),
      t("concert.saveFailed"),
    );
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose(false)}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t(concert ? "concert.editTitle" : "concert.going")}</Text>
          <Pressable onPress={() => onClose(false)} hitSlop={10} accessibilityRole="button">
            <Text style={styles.cancel}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {fixed ? (
            <Text style={styles.artist}>{fixed.artist}</Text>
          ) : (
            <>
              <Text style={styles.label}>{t("concert.artist")}</Text>
              <TextField
                placeholder={t("concert.artistPlaceholder")}
                value={name}
                onChangeText={setName}
                maxLength={200}
              />
            </>
          )}
          <Text style={styles.label}>{t("concert.day")}</Text>
          <DateField value={day} onChange={setDay} />
          <Text style={styles.label}>{t("concert.venue")}</Text>
          <TextField
            placeholder={t("concert.venuePlaceholder")}
            value={venue}
            onChangeText={setVenue}
            maxLength={120}
          />
          <View style={styles.remind}>
            <View style={styles.flex}>
              <Text style={styles.remindLabel}>{t("concert.remind")}</Text>
              <Text style={styles.hint}>{t(denied ? "concert.remindDenied" : "concert.remindHint")}</Text>
            </View>
            <Switch
              value={remind}
              onValueChange={toggleRemind}
              trackColor={{ true: colors.accent, false: colors.border }}
              accessibilityLabel={t("concert.remind")}
            />
          </View>
          <Text style={styles.hint}>{t("concert.private")}</Text>
          <ErrorText>{error}</ErrorText>
          <Button title={t(concert ? "common.save" : "concert.add")} onPress={save} loading={busy && !confirming} />
          {concert ? (
            <Pressable
              onPress={() =>
                confirming ? run(() => deleteConcert(concert.id), t("concert.deleteFailed")) : setConfirming(true)
              }
              disabled={busy}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.delete}>{t(confirming ? "concert.deleteConfirm" : "concert.delete")}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  remind: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 },
  remindLabel: { color: colors.text, fontSize: 15, fontWeight: "700" },
  sheet: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  cancel: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  content: { padding: 16, paddingTop: 0, gap: 10 },
  artist: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  label: { color: colors.textSoft, fontSize: 13, fontWeight: "700", marginTop: 6 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  delete: { color: colors.danger, fontSize: 15, fontWeight: "700", textAlign: "center", paddingVertical: 10 },
});
