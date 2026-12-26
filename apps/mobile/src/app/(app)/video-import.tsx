import Ionicons from "@expo/vector-icons/Ionicons";
import { type LibraryStatus } from "@momenta/shared";
import * as DocumentPicker from "expo-document-picker";
import { FileDropHint, FileDropOverlay } from "@/components/file-drop-overlay";
import { Pressable } from "@/components/pressable";
import { type DroppedFile, useFileDrop } from "@/lib/file-drop";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import {
  fetchAnilist,
  parsePastedList,
  matchEntries,
  isBookSource,
  maxEntries,
  parseVideoFile,
  saveImported,
  type ImportEntry,
  type MatchedEntry,
  type VideoSource,
} from "@/lib/video-import";
import { useAuth } from "@/providers/auth-provider";
import { t, type TKey } from "@/lib/i18n";
import { libraryStatusLabel } from "@/lib/labels";

const SOURCES: { key: VideoSource; label: string | TKey }[] = [
  { key: "netflix", label: "Netflix" },
  { key: "prime", label: "Prime Video" },
  { key: "letterboxd", label: "Letterboxd" },
  { key: "imdb", label: "IMDb" },
  { key: "anilist", label: "AniList" },
  { key: "mal", label: "MyAnimeList" },
  { key: "goodreads", label: "Goodreads" },
  { key: "storygraph", label: "StoryGraph" },
  { key: "paste", label: "videoImport.otherPlatforms" },
];

const GUIDE: Record<VideoSource, { steps: TKey[]; url: string; urlLabel: TKey; note: TKey }> = {
  netflix: {
    steps: ["videoImport.netflixStep1", "videoImport.netflixStep2", "videoImport.netflixStep3"],
    url: "https://www.netflix.com/viewingactivity",
    urlLabel: "videoImport.netflixUrlLabel",
    note: "videoImport.netflixNote",
  },
  prime: {
    steps: ["videoImport.primeStep1", "videoImport.primeStep2", "videoImport.primeStep3"],
    url: "https://www.amazon.com.tr/hz/privacy-central/data-requests/preview.html",
    urlLabel: "videoImport.primeUrlLabel",
    note: "videoImport.primeNote",
  },
  paste: {
    steps: ["videoImport.pasteStep1", "videoImport.pasteStep2", "videoImport.pasteStep3"],
    url: "https://www.justwatch.com/tr",
    urlLabel: "videoImport.pasteUrlLabel",
    note: "videoImport.pasteNote",
  },
  letterboxd: {
    steps: ["videoImport.letterboxdStep1", "videoImport.letterboxdStep2"],
    url: "https://letterboxd.com/settings/data/",
    urlLabel: "videoImport.letterboxdUrlLabel",
    note: "videoImport.letterboxdNote",
  },
  imdb: {
    steps: ["videoImport.imdbStep1", "videoImport.imdbStep2", "videoImport.imdbStep3"],
    url: "https://www.imdb.com/list/ratings",
    urlLabel: "videoImport.imdbUrlLabel",
    note: "videoImport.imdbNote",
  },
  anilist: {
    steps: ["videoImport.anilistStep1"],
    url: "https://anilist.co/",
    urlLabel: "videoImport.anilistUrlLabel",
    note: "videoImport.anilistNote",
  },
  goodreads: {
    steps: ["videoImport.goodreadsStep1", "videoImport.goodreadsStep2"],
    url: "https://www.goodreads.com/review/import",
    urlLabel: "videoImport.goodreadsUrlLabel",
    note: "videoImport.goodreadsNote",
  },
  storygraph: {
    steps: ["videoImport.storygraphStep1", "videoImport.storygraphStep2"],
    url: "https://app.thestorygraph.com/user-export",
    urlLabel: "videoImport.storygraphUrlLabel",
    note: "videoImport.storygraphNote",
  },
  mal: {
    steps: ["videoImport.malStep1", "videoImport.malStep2"],
    url: "https://myanimelist.net/panel.php?go=export",
    urlLabel: "videoImport.malUrlLabel",
    note: "videoImport.malNote",
  },
};

const ORDER: LibraryStatus[] = ["completed", "in_progress", "planned", "dropped"];

/** Film / dizi / anime / kitap kitaplığını Netflix, Letterboxd, IMDb, AniList, MyAnimeList, Goodreads ya da StoryGraph'tan aktar. */
export default function VideoImportScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [source, setSource] = useState<VideoSource>("netflix");
  const [entries, setEntries] = useState<ImportEntry[] | null>(null);
  const [user, setUser] = useState("");
  const [pasted, setPasted] = useState("");
  const [pasteStatus, setPasteStatus] = useState<LibraryStatus>("completed");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ matched: MatchedEntry[]; unmatched: number } | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guide = GUIDE[source];
  // Durum adları kaynağın türüne göre: "İzledim" / "Okudum".
  const labelType = isBookSource(source) ? "book" : "movie";

  function reset(next: VideoSource) {
    setSource(next);
    setEntries(null);
    setError(null);
  }

  async function pick() {
    if (source === "anilist" || source === "paste") return;
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    await read(res.assets[0]);
  }

  /** Seçilen ya da (web'de) sürüklenip bırakılan dosyayı okur. */
  async function read(asset: DocumentPicker.DocumentPickerAsset | DroppedFile) {
    if (source === "anilist" || source === "paste") return;
    setError(null);
    setBusy(true);
    try {
      const list = await parseVideoFile(source, asset);
      if (list.length === 0) setError(t("videoImport.noContent"));
      else setEntries(list);
    } catch {
      setError(t("videoImport.readFailed"));
    } finally {
      setBusy(false);
    }
  }

  // Web: dosya pencereye bırakılınca da okunur (dosyalı kaynaklarda; eşleştirme / kaydetme sürerken değil).
  const fileSource = source !== "anilist" && source !== "paste";
  const dragging = useFileDrop((f) => void read(f), fileSource && !busy && progress === null && !saving && !done);

  async function run() {
    setError(null);
    setProgress(0);
    try {
      if (source === "anilist") {
        const list = await fetchAnilist(user.trim());
        setResult({ matched: list, unmatched: 0 });
      } else if (source === "paste") {
        const list = parsePastedList(pasted, pasteStatus);
        if (list.length === 0) throw new Error(t("videoImport.noNames"));
        setResult(await matchEntries(list, setProgress));
      } else if (entries) {
        setResult(await matchEntries(entries, setProgress));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("videoImport.matchFailed"));
    } finally {
      setProgress(null);
    }
  }

  async function save() {
    if (!userId || !result) return;
    setSaving(true);
    setError(null);
    try {
      const chosen = result.matched.filter((m) => !excluded.has(m.media.id));
      await saveImported(userId, chosen);
      setDone(t("videoImport.doneAdded", { count: chosen.length }));
    } catch {
      setError(t("videoImport.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  const toggle = (id: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (done) {
    return (
      <SafeAreaView style={styles.center} edges={["bottom"]}>
        <Ionicons name="checkmark-circle" size={56} color={colors.ok} />
        <Text style={styles.doneText}>{done}</Text>
        <Button title={t("videoImport.goLibrary")} onPress={() => router.replace("/library")} />
      </SafeAreaView>
    );
  }

  if (result) {
    const chosen = result.matched.filter((m) => !excluded.has(m.media.id)).length;
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.summary}>
            {result.unmatched
              ? t("videoImport.foundUnmatched", { count: result.matched.length, unmatched: result.unmatched })
              : t("videoImport.found", { count: result.matched.length })}
          </Text>
          {ORDER.map((st) => {
            const list = result.matched.filter((m) => m.status === st);
            if (list.length === 0) return null;
            return (
              <View key={st} style={styles.block}>
                <Text style={styles.sectionTitle}>
                  {libraryStatusLabel(labelType, st)} <Text style={styles.count}>{list.length}</Text>
                </Text>
                {list.map((m) => {
                  const on = !excluded.has(m.media.id);
                  return (
                    <Pressable
                      key={m.media.id}
                      onPress={() => toggle(m.media.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <View style={styles.itemRow}>
                        <View style={[styles.flex, !on && styles.dim]}>
                          <MediaRow
                            item={m.media}
                            footer={
                              m.rating ? (
                                <Text style={styles.myRating}>{t("videoImport.yourRating", { rating: m.rating })}</Text>
                              ) : undefined
                            }
                          />
                        </View>
                        <Ionicons
                          name={on ? "checkmark-circle" : "ellipse-outline"}
                          size={24}
                          color={on ? colors.accent : colors.textMuted}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>
        <View style={styles.footer}>
          <ErrorText>{error}</ErrorText>
          <Button
            title={chosen ? t("videoImport.addItems", { count: chosen }) : t("videoImport.noneSelected")}
            onPress={save}
            loading={saving}
          />
        </View>
      </SafeAreaView>
    );
  }

  const ready =
    source === "anilist" ? user.trim().length >= 2 : source === "paste" ? pasted.trim().length >= 2 : !!entries?.length;
  const pasteCount = source === "paste" ? parsePastedList(pasted, pasteStatus).length : 0;

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.tabs}>
          {SOURCES.map((s) => (
            <Pressable key={s.key} onPress={() => reset(s.key)} style={[styles.tab, source === s.key && styles.tabOn]}>
              <Text style={[styles.tabText, source === s.key && styles.tabTextOn]}>
                {s.key === "paste" ? t("videoImport.otherPlatforms") : s.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          {guide.steps.map((step, i) => (
            <View key={i} style={styles.step}>
              <Text style={styles.stepNo}>{i + 1}</Text>
              <Text style={styles.stepText}>{t(step)}</Text>
            </View>
          ))}
          <Pressable onPress={() => WebBrowser.openBrowserAsync(guide.url)} style={styles.linkRow} hitSlop={6}>
            <Ionicons name="open-outline" size={16} color={colors.accent} />
            <Text style={styles.link}>{t(guide.urlLabel)}</Text>
          </Pressable>
          <Text style={styles.note}>{t(guide.note)}</Text>
        </View>

        {source === "anilist" ? (
          <TextField
            placeholder={t("videoImport.anilistPlaceholder")}
            value={user}
            onChangeText={setUser}
            autoCapitalize="none"
          />
        ) : source === "paste" ? (
          <View style={styles.pasteBlock}>
            <TextField
              placeholder={t("videoImport.pastePlaceholder")}
              value={pasted}
              onChangeText={setPasted}
              multiline
              style={styles.pasteInput}
              autoCapitalize="none"
            />
            <View style={styles.statusRow}>
              {(["completed", "in_progress", "planned"] as LibraryStatus[]).map((st) => (
                <Pressable
                  key={st}
                  onPress={() => setPasteStatus(st)}
                  style={[styles.tab, pasteStatus === st && styles.tabOn]}
                >
                  <Text style={[styles.tabText, pasteStatus === st && styles.tabTextOn]}>
                    {libraryStatusLabel("movie", st)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {pasteCount ? <Text style={styles.note}>{t("videoImport.namesFound", { count: pasteCount })}</Text> : null}
          </View>
        ) : (
          <Text style={styles.privacy}>{t("videoImport.privacy")}</Text>
        )}

        {busy ? <ActivityIndicator color={colors.accent} /> : null}
        {entries ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("videoImport.foundInFile", { count: entries.length })}</Text>
            <Text style={styles.note}>
              {ORDER.map((st) => {
                const n = entries.filter((e) => e.status === st).length;
                return n ? `${libraryStatusLabel(labelType, st)}: ${n}` : null;
              })
                .filter(Boolean)
                .join(" · ")}
              {entries.length >= maxEntries(source) ? t("videoImport.maxEntries", { max: maxEntries(source) }) : ""}
            </Text>
          </View>
        ) : null}
        {progress !== null ? (
          <View style={styles.progress}>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
            <Text style={styles.note}>{t("videoImport.matching", { percent: Math.round(progress * 100) })}</Text>
          </View>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </ScrollView>

      <View style={styles.footer}>
        {ready ? (
          <Button
            title={source === "anilist" ? t("videoImport.fetchList") : t("videoImport.match")}
            onPress={run}
            loading={progress !== null}
          />
        ) : source !== "anilist" && source !== "paste" ? (
          <>
            <Button title={t("videoImport.pickFile")} onPress={pick} loading={busy} />
            <FileDropHint />
          </>
        ) : null}
      </View>
      <FileDropOverlay visible={dragging} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 14, paddingBottom: 30 },
  flex: { flex: 1 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 8 },
  tabOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  tabText: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, gap: 10 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  step: { flexDirection: "row", gap: 10 },
  stepNo: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "800",
    width: 20,
    height: 20,
    lineHeight: 18,
    textAlign: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  stepText: { flex: 1, color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  link: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  privacy: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  progress: { gap: 6 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: colors.accent },
  footer: { padding: 20, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  summary: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  block: { gap: 4 },
  sectionTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 8 },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dim: { opacity: 0.35 },
  pasteBlock: { gap: 10 },
  pasteInput: { minHeight: 160, textAlignVertical: "top" },
  statusRow: { flexDirection: "row", gap: 8 },
  myRating: { color: colors.star, fontSize: 12, fontWeight: "700" },
  doneText: { color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" },
});
