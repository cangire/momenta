import type { ListEntry } from "@momenta/shared";
import { useState } from "react";
import { FlatList, Linking, Modal, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { listPerfClip } from "@/lib/list-perf";
import { SONG_APPS, songsAsText, tracksOf } from "@/lib/playlist";

/**
 * Buradaki çalma listesini başka müzik uygulamasında kullanma: şarkılar tek tek orada açılır ya da liste metin olarak
 * taşınır. Hesap bağlanmaz (docs/third-party-terms.md). Kapak gösterilmez: görseller Apple'ın mağaza içeriği.
 */
export function SongExportSheet({ entries, onClose }: { entries: ListEntry[]; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const tracks = tracksOf(entries);
  // Film, kitap, albüm… aktarılmaz: karışık listede eksik sanılmasın.
  const skipped = entries.length - tracks.length;
  const failed = () => setError(t("songExport.failed"));

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t("list.exportSongs")}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={styles.link}>{t("common.done")}</Text>
          </Pressable>
        </View>
        <FlatList
          {...listPerfClip}
          data={tracks}
          keyExtractor={(e) => e.media.id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.block}>
              <Text style={styles.heading}>{t("songExport.whole")}</Text>
              <Text style={styles.hint}>{t("songExport.wholeHint")}</Text>
              {skipped > 0 ? <Text style={styles.hint}>{t("songExport.skipped", { count: skipped })}</Text> : null}
              <Button
                title={t("songExport.copy")}
                onPress={() => void Share.share({ message: songsAsText(entries) }).catch(failed)}
              />
              <ErrorText>{error}</ErrorText>
              <Text style={styles.heading}>{t("songExport.oneByOne")}</Text>
            </View>
          }
          renderItem={({ item: { media: m } }) => (
            <View style={styles.row}>
              <Text style={styles.song} numberOfLines={1}>
                {m.title}
              </Text>
              {m.originalTitle ? (
                <Text style={styles.hint} numberOfLines={1}>
                  {m.originalTitle}
                </Text>
              ) : null}
              <View style={styles.apps}>
                {SONG_APPS.map((app) => (
                  <Pressable
                    key={app.name}
                    onPress={() => void Linking.openURL(app.url(m)).catch(failed)}
                    style={styles.app}
                    hitSlop={4}
                    accessibilityRole="link"
                    accessibilityLabel={`${app.name}: ${m.title}`}
                  >
                    <Text style={styles.appText}>{app.name}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  link: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  content: { padding: 16, paddingTop: 0 },
  block: { gap: 10 },
  heading: { color: colors.text, fontSize: 16, fontWeight: "700", marginTop: 6 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  row: { paddingVertical: 12, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  song: { color: colors.text, fontSize: 15, fontWeight: "700" },
  apps: { flexDirection: "row", gap: 8, marginTop: 6 },
  app: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 7 },
  appText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
});
