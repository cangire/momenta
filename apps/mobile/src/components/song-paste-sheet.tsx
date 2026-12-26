import type { SearchResult } from "@momenta/shared";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { addManyToList } from "@/lib/lists";
import { matchSongs, MAX_SONGS, parseSongs } from "@/lib/playlist";

/** Şarkıları topluca ekleme: "Sanatçı - Şarkı" satırları yapıştırılır, bulunanlar gösterilir, onaylanınca eklenir. */
export function SongPasteSheet({
  listId,
  inList,
  onClose,
}: {
  listId: string;
  inList: Set<string>;
  onClose: (added: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ found: SearchResult[]; missing: string[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { songs, unread } = parseSongs(text);
  const fresh = result?.found.filter((m) => !inList.has(m.id)) ?? [];

  async function find() {
    if (songs.length === 0) {
      setError(t("songPaste.noneRead"));
      return;
    }
    setError(null);
    setProgress(0);
    try {
      const r = await matchSongs(songs.slice(0, MAX_SONGS), setProgress);
      setResult({ found: r.found, missing: [...r.missing, ...unread, ...songs.slice(MAX_SONGS).map((s) => s.line)] });
    } catch {
      setError(t("songPaste.failed"));
    } finally {
      setProgress(null);
    }
  }

  async function add() {
    setSaving(true);
    setError(null);
    try {
      await addManyToList(
        listId,
        fresh.map((m) => m.id),
      );
      onClose(true);
    } catch {
      setError(t("list.addFailed"));
      setSaving(false);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose(false)}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t("songPaste.title")}</Text>
          <Pressable onPress={() => onClose(false)} hitSlop={10} accessibilityRole="button">
            <Text style={styles.link}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          {result ? (
            <>
              <Text style={styles.count}>{t("songPaste.found", { count: result.found.length })}</Text>
              {result.found.length > fresh.length ? (
                <Text style={styles.hint}>{t("songPaste.already", { count: result.found.length - fresh.length })}</Text>
              ) : null}
              {fresh.map((m) => (
                <MediaRow key={m.id} item={m} />
              ))}
              {result.missing.length ? (
                <>
                  <Text style={styles.count}>{t("songPaste.missing", { count: result.missing.length })}</Text>
                  {result.missing.map((line) => (
                    <Text key={line} style={styles.hint}>
                      {line}
                    </Text>
                  ))}
                </>
              ) : null}
              <ErrorText>{error}</ErrorText>
              {fresh.length ? (
                <Button title={t("songPaste.add", { count: fresh.length })} onPress={add} loading={saving} />
              ) : null}
              <Pressable onPress={() => setResult(null)} hitSlop={8} disabled={saving}>
                <Text style={[styles.link, styles.back]}>{t("songPaste.edit")}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.hint}>{t("songPaste.hint", { max: MAX_SONGS })}</Text>
              <TextField
                placeholder={t("songPaste.placeholder")}
                value={text}
                onChangeText={setText}
                multiline
                autoCorrect={false}
                editable={progress === null}
                style={styles.input}
              />
              <ErrorText>{error}</ErrorText>
              {progress !== null ? (
                <Text style={styles.hint}>
                  {t("songPaste.searching", { done: progress, total: Math.min(songs.length, MAX_SONGS) })}
                </Text>
              ) : null}
              <Button title={t("songPaste.find")} onPress={find} loading={progress !== null} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  link: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  back: { textAlign: "center", paddingVertical: 8 },
  content: { padding: 16, paddingTop: 0, gap: 12 },
  count: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 6 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  input: { minHeight: 200, textAlignVertical: "top" },
});
