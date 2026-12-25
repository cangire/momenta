import Ionicons from "@expo/vector-icons/Ionicons";
import type { LibraryStatus, SearchResult } from "@momenta/shared";
import * as DocumentPicker from "expo-document-picker";
import { FileDropHint, FileDropOverlay } from "@/components/file-drop-overlay";
import { Pressable } from "@/components/pressable";
import { type DroppedFile, useFileDrop } from "@/lib/file-drop";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, ScrollView, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { t, type TKey } from "@/lib/i18n";
import { importLibraryEntries } from "@/lib/library";
import { listPerfClip } from "@/lib/list-perf";
import { LIMITS, matchLibrary, parseLibraryFile, type MatchResult, type ParsedLibrary } from "@/lib/music-import";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

type Source = "spotify" | "youtube";

const GUIDE: Record<Source, { title: string; steps: TKey[]; url: string; urlLabel: string | TKey; wait: TKey }> = {
  spotify: {
    title: "Spotify",
    steps: [
      "musicImport.spotifyStep1",
      "musicImport.spotifyStep2",
      "musicImport.spotifyStep3",
      "musicImport.spotifyStep4",
    ],
    url: "https://www.spotify.com/account/privacy/",
    urlLabel: "musicImport.spotifyUrlLabel",
    wait: "musicImport.spotifyWait",
  },
  youtube: {
    title: "YouTube Music",
    steps: [
      "musicImport.youtubeStep1",
      "musicImport.youtubeStep2",
      "musicImport.youtubeStep3",
      "musicImport.youtubeStep4",
    ],
    url: "https://takeout.google.com/",
    urlLabel: "Google Takeout",
    wait: "musicImport.youtubeWait",
  },
};

const STATUS_OPTIONS: { status: LibraryStatus; label: TKey }[] = [
  { status: "completed", label: "musicImport.statusCompleted" },
  { status: "in_progress", label: "musicImport.statusInProgress" },
  { status: "planned", label: "musicImport.statusPlanned" },
];

/**
 * Müzik kitaplığını dosyadan içe aktar: Spotify hesap verileri ya da Google Takeout (YouTube Music).
 * Dosya telefonda okunur; yalnızca şarkı/albüm/podcast/sanatçı adları eşleştirme için sunucuya gider.
 */
export default function MusicImportScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [source, setSource] = useState<Source>("spotify");
  const [parsed, setParsed] = useState<ParsedLibrary | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [followArtists, setFollowArtists] = useState(true);
  const [status, setStatus] = useState<LibraryStatus>("completed");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guide = GUIDE[source];

  async function pick() {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ["application/zip", "application/json", "text/csv", "text/comma-separated-values", "*/*"],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    await read(res.assets[0]);
  }

  /** Seçilen ya da (web'de) sürüklenip bırakılan dosyayı okur. */
  async function read(asset: DocumentPicker.DocumentPickerAsset | DroppedFile) {
    setError(null);
    setReading(true);
    setParsed(null);
    setMatch(null);
    try {
      const lib = await parseLibraryFile(asset);
      if (lib.files.length === 0) {
        setError(source === "spotify" ? t("musicImport.noSpotify") : t("musicImport.noYoutube"));
      } else setParsed(lib);
    } catch {
      setError(t("musicImport.readFailed"));
    } finally {
      setReading(false);
    }
  }

  // Web: dosya pencereye bırakılınca da okunur (eşleştirme / kaydetme sürerken değil).
  const dragging = useFileDrop((f) => void read(f), !reading && progress === null && !saving && !done);

  async function runMatch() {
    if (!parsed) return;
    setError(null);
    setProgress(0);
    try {
      setMatch(await matchLibrary(parsed, setProgress));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("musicImport.matchFailed"));
    } finally {
      setProgress(null);
    }
  }

  async function save() {
    if (!userId || !match) return;
    setSaving(true);
    setError(null);
    try {
      const media = [...match.albums, ...match.tracks, ...match.shows].filter((m) => !excluded.has(m.id));
      await importLibraryEntries(media.map((m) => ({ mediaId: m.id, status })));
      let followed = 0;
      if (followArtists && match.artists.length) {
        const rows = match.artists
          .filter((a) => !excluded.has(a.id))
          .map((a) => ({ person_id: a.id, name: a.name, role: "Sanatçı", photo_url: a.photoUrl }));
        const { error: fErr } = await supabase
          .from("person_follows")
          .upsert(rows, { onConflict: "user_id,person_id", ignoreDuplicates: true });
        if (fErr) throw fErr;
        followed = rows.length;
      }
      setDone(
        followed
          ? t("musicImport.doneAddedFollowed", { count: media.length, followed })
          : t("musicImport.doneAdded", { count: media.length }),
      );
    } catch {
      setError(t("musicImport.saveFailed"));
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

  // ---------------------------------------------------------------- sonuç
  if (done) {
    return (
      <SafeAreaView style={styles.center} edges={["bottom"]}>
        <Ionicons name="checkmark-circle" size={56} color={colors.ok} />
        <Text style={styles.doneText}>{done}</Text>
        <Button title={t("musicImport.goLibrary")} onPress={() => router.replace("/library")} />
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------- inceleme
  if (match) {
    const sections: { title: string; items: SearchResult[] }[] = [
      { title: t("musicImport.albums"), items: match.albums },
      { title: t("musicImport.tracks"), items: match.tracks },
      { title: t("musicImport.podcasts"), items: match.shows },
    ].filter((s) => s.items.length > 0);
    const selectedCount = [...match.albums, ...match.tracks, ...match.shows].filter((m) => !excluded.has(m.id)).length;
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <SectionList
          {...listPerfClip}
          sections={sections.map((s) => ({ title: s.title, data: s.items }))}
          keyExtractor={(m, i) => `${m.id}-${i}`}
          stickySectionHeadersEnabled={false}
          extraData={excluded}
          contentContainerStyle={styles.resultList}
          ItemSeparatorComponent={() => <View style={styles.itemGap} />}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              <Text style={styles.summary}>
                {match.unmatched
                  ? t("musicImport.foundUnmatched", {
                      count: match.albums.length + match.tracks.length + match.shows.length,
                      unmatched: match.unmatched,
                    })
                  : t("musicImport.found", { count: match.albums.length + match.tracks.length + match.shows.length })}
              </Text>

              {match.artists.length > 0 ? (
                <View style={styles.block}>
                  <Pressable onPress={() => setFollowArtists((v) => !v)} style={styles.followRow}>
                    <Ionicons
                      name={followArtists ? "checkbox" : "square-outline"}
                      size={22}
                      color={followArtists ? colors.accent : colors.textMuted}
                    />
                    <Text style={styles.followText}>
                      {t("musicImport.followArtists", { count: match.artists.length })}
                    </Text>
                  </Pressable>
                  {followArtists ? (
                    <ScrollView
                      horizontal
                      scrollsToTop={false}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.artists}
                    >
                      {match.artists.map((a) => (
                        <Pressable key={a.id} onPress={() => toggle(a.id)} style={styles.artist}>
                          <View style={excluded.has(a.id) && styles.dim}>
                            <PersonAvatar name={a.name} photoUrl={a.photoUrl} size={48} />
                          </View>
                          <Text style={[styles.artistName, excluded.has(a.id) && styles.dim]} numberOfLines={1}>
                            {a.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Text style={[styles.sectionTitle, styles.sectionHead]}>
              {section.title} <Text style={styles.count}>{section.data.length}</Text>
            </Text>
          )}
          renderItem={({ item: m }) => {
            const on = !excluded.has(m.id);
            return (
              <Pressable onPress={() => toggle(m.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <View style={styles.itemRow}>
                  <View style={[styles.flex, !on && styles.dim]}>
                    <MediaRow item={m} />
                  </View>
                  <Ionicons
                    name={on ? "checkmark-circle" : "ellipse-outline"}
                    size={24}
                    color={on ? colors.accent : colors.textMuted}
                  />
                </View>
              </Pressable>
            );
          }}
        />

        <View style={styles.footer}>
          <View style={styles.statusRow}>
            {STATUS_OPTIONS.map((o) => (
              <Pressable
                key={o.status}
                onPress={() => setStatus(o.status)}
                style={[styles.chip, status === o.status && styles.chipOn]}
              >
                <Text style={[styles.chipText, status === o.status && styles.chipTextOn]}>{t(o.label)}</Text>
              </Pressable>
            ))}
          </View>
          <ErrorText>{error}</ErrorText>
          <Button
            title={selectedCount ? t("musicImport.addItems", { count: selectedCount }) : t("musicImport.noneSelected")}
            onPress={save}
            loading={saving}
          />
        </View>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------- dosya seçimi
  const total = parsed ? parsed.tracks.length + parsed.albums.length + parsed.shows.length + parsed.artists.length : 0;
  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.tabs}>
          {(["spotify", "youtube"] as Source[]).map((s) => (
            <Pressable
              key={s}
              onPress={() => {
                setSource(s);
                setParsed(null);
                setError(null);
              }}
              style={[styles.tab, source === s && styles.tabOn]}
            >
              <Text style={[styles.tabText, source === s && styles.tabTextOn]}>{GUIDE[s].title}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("musicImport.howTo", { title: guide.title })}</Text>
          {guide.steps.map((step, i) => (
            <View key={i} style={styles.step}>
              <Text style={styles.stepNo}>{i + 1}</Text>
              <Text style={styles.stepText}>{t(step)}</Text>
            </View>
          ))}
          <Pressable onPress={() => WebBrowser.openBrowserAsync(guide.url)} style={styles.linkRow} hitSlop={6}>
            <Ionicons name="open-outline" size={16} color={colors.accent} />
            <Text style={styles.link}>
              {guide.urlLabel === "Google Takeout" ? guide.urlLabel : t(guide.urlLabel as TKey)}
            </Text>
          </Pressable>
          <Text style={styles.note}>{t(guide.wait)}</Text>
        </View>

        <Text style={styles.privacy}>{t("musicImport.privacy")}</Text>

        {reading ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}

        {parsed ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("musicImport.foundInFile")}</Text>
            <Text style={styles.stepText}>
              {[
                parsed.albums.length && t("musicImport.cntAlbums", { count: parsed.albums.length }),
                parsed.tracks.length && t("musicImport.cntTracks", { count: parsed.tracks.length }),
                parsed.shows.length && t("musicImport.cntShows", { count: parsed.shows.length }),
                parsed.artists.length && t("musicImport.cntArtists", { count: parsed.artists.length }),
              ]
                .filter(Boolean)
                .join(" · ") || t("musicImport.nothing")}
            </Text>
            {parsed.tracks.length >= LIMITS.tracks ? (
              <Text style={styles.note}>{t("musicImport.bigLibrary", { count: LIMITS.tracks })}</Text>
            ) : null}
            {progress !== null ? (
              <View style={styles.progressBlock}>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
                </View>
                <Text style={styles.note}>
                  {t("musicImport.matching", { percent: Math.round(progress * 100), total })}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <ErrorText>{error}</ErrorText>
      </ScrollView>

      <View style={styles.footer}>
        {parsed && total > 0 ? (
          <Button title={t("musicImport.match")} onPress={runMatch} loading={progress !== null} />
        ) : (
          <>
            <Button title={t("musicImport.pickFile")} onPress={pick} loading={reading} />
            <FileDropHint />
          </>
        )}
        {parsed ? (
          <Pressable onPress={pick} style={styles.secondary} hitSlop={6}>
            <Text style={styles.link}>{t("musicImport.pickOther")}</Text>
          </Pressable>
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
  tabs: { flexDirection: "row", gap: 8 },
  tab: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 8 },
  tabOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  tabText: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, gap: 10 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  step: { flexDirection: "row", gap: 10 },
  stepNo: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "800",
    width: 20,
    height: 20,
    textAlign: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  stepText: { flex: 1, color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  link: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  privacy: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  spinner: { marginTop: 10 },
  progressBlock: { gap: 6 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: colors.accent },
  footer: { padding: 20, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  secondary: { alignItems: "center" },
  summary: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  block: { gap: 6 },
  resultList: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 30 },
  headerBlock: { gap: 14 },
  itemGap: { height: 6 },
  sectionHead: { marginTop: 22, marginBottom: 6 },
  sectionTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 8 },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dim: { opacity: 0.35 },
  followRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  followText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  artists: { gap: 12, paddingVertical: 6 },
  artist: { width: 64, alignItems: "center", gap: 4 },
  artistName: { color: colors.textSoft, fontSize: 12, textAlign: "center" },
  statusRow: { flexDirection: "row", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
  doneText: { color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" },
});
