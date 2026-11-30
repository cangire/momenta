import Ionicons from "@expo/vector-icons/Ionicons";
import { type LibraryStatus } from "@momenta/shared";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { colors } from "@/constants/colors";
import {
  fetchAnilist,
  parsePastedList,
  matchEntries,
  MAX_ENTRIES,
  parseVideoFile,
  saveImported,
  type ImportEntry,
  type MatchedEntry,
  type VideoSource,
} from "@/lib/video-import";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel } from "@/lib/labels";

const SOURCES: { key: VideoSource; label: string }[] = [
  { key: "netflix", label: "Netflix" },
  { key: "prime", label: "Prime Video" },
  { key: "letterboxd", label: "Letterboxd" },
  { key: "imdb", label: "IMDb" },
  { key: "anilist", label: "AniList" },
  { key: "mal", label: "MyAnimeList" },
  { key: "paste", label: "Diğer platformlar" },
];

const GUIDE: Record<VideoSource, { steps: string[]; url: string; urlLabel: string; note: string }> = {
  netflix: {
    steps: [
      "Netflix'e tarayıcıdan gir: Hesap → Profil → İzleme etkinliği.",
      "Sayfanın en altındaki “Tümünü indir”e dokun; NetflixViewingHistory.csv iner.",
      "Dosyayı buradan seç.",
    ],
    url: "https://www.netflix.com/viewingactivity",
    urlLabel: "Netflix izleme etkinliği",
    note: "İzlediğin filmler ve diziler gelir. Son 60 günde izlediğin diziler “izliyorum” olarak eklenir. Netflix puan vermediği için puanlar boş kalır.",
  },
  prime: {
    steps: [
      "Amazon'a tarayıcıdan gir: Hesabım → Veri ve gizlilik → “Verilerini iste” (Request your data).",
      "Listeden “Prime Video”yu seç ve isteği gönder; Amazon e-postayla indirme bağlantısı yollar (birkaç gün sürebilir).",
      "İnen zip dosyasını açmadan buradan seç.",
    ],
    url: "https://www.amazon.com.tr/hz/privacy-central/data-requests/preview.html",
    urlLabel: "Amazon veri talebi",
    note: "İzlediğin filmler ve diziler gelir. Son 60 günde izlediğin diziler “izliyorum” olarak eklenir.",
  },
  paste: {
    steps: [
      "HBO Max, Disney+, Exxen, TOD, tabii, Gain… izleme geçmişi dışa aktarmayan her platform için.",
      "İzlediklerinin adlarını alt alta yaz ya da bir yerden kopyalayıp yapıştır. Sona yıl ekleyebilirsin: “Kızıl Goncalar (2023)”.",
      "Dizi bölümlerini (“Dizi: 2. Sezon: …”) olduğu gibi yapıştırabilirsin; diziye birleştirilir.",
    ],
    url: "https://www.justwatch.com/tr",
    urlLabel: "Hatırlamak için: JustWatch",
    note: "Her satır TMDB'de aranır; inceleme ekranında yanlış eşleşenleri çıkarabilirsin.",
  },
  letterboxd: {
    steps: [
      "Letterboxd'a tarayıcıdan gir: Ayarlar → Data → “Export your data”.",
      "İnen zip dosyasını açmadan buradan seç.",
    ],
    url: "https://letterboxd.com/settings/data/",
    urlLabel: "Letterboxd veri sayfası",
    note: "İzlediğin filmler, puanların (5 yıldız → 10 üzerinden) ve izleme listen (“izleyeceğim”) gelir.",
  },
  imdb: {
    steps: [
      "IMDb'de “Puanlarım” (Your Ratings) ya da “İzleme listesi” sayfasını aç.",
      "Sağ üstteki üç nokta → “Export” ile CSV'yi indir (her liste ayrı dosya).",
      "Dosyayı buradan seç; diğer listeyi sonra ayrıca aktarabilirsin.",
    ],
    url: "https://www.imdb.com/list/ratings",
    urlLabel: "IMDb puanlarım",
    note: "Puan dosyası “izledim + puan”, izleme listesi “izleyeceğim” olarak eklenir. IMDb kimliğiyle birebir eşleşir.",
  },
  anilist: {
    steps: ["AniList kullanıcı adını yaz (profilin herkese açık olmalı)."],
    url: "https://anilist.co/",
    urlLabel: "AniList",
    note: "İzlediğin, izlemekte olduğun, planladığın ve bıraktığın animeler puanlarıyla gelir. Dosya gerekmez.",
  },
  mal: {
    steps: [
      "MyAnimeList'e gir: Profil → “Export” (List Export) → Anime List → Export.",
      "İnen .xml.gz dosyasını açmadan buradan seç.",
    ],
    url: "https://myanimelist.net/panel.php?go=export",
    urlLabel: "MyAnimeList dışa aktarma",
    note: "Anime listen durumlarıyla ve puanlarınla gelir.",
  },
};

const ORDER: LibraryStatus[] = ["completed", "in_progress", "planned", "dropped"];

/** Film / dizi / anime kitaplığını Netflix, Letterboxd, IMDb, AniList ya da MyAnimeList'ten aktar. */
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
    setBusy(true);
    try {
      const list = await parseVideoFile(source, res.assets[0]);
      if (list.length === 0) setError("Bu dosyada içerik bulunamadı. Doğru dosyayı seçtiğinden emin ol.");
      else setEntries(list);
    } catch {
      setError("Dosya okunamadı. Doğru dosyayı seçtiğinden emin ol.");
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    setError(null);
    setProgress(0);
    try {
      if (source === "anilist") {
        const list = await fetchAnilist(user.trim());
        setResult({ matched: list, unmatched: 0 });
      } else if (source === "paste") {
        const list = parsePastedList(pasted, pasteStatus);
        if (list.length === 0) throw new Error("Listede ad bulunamadı.");
        setResult(await matchEntries(list, setProgress));
      } else if (entries) {
        setResult(await matchEntries(entries, setProgress));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eşleştirme yapılamadı.");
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
      setDone(`${chosen.length} içerik kütüphanene eklendi.`);
    } catch {
      setError("Kaydedilemedi, tekrar dene.");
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
        <Ionicons name="checkmark-circle" size={56} color="#34D399" />
        <Text style={styles.doneText}>{done}</Text>
        <Button title="Kütüphaneme git" onPress={() => router.replace("/library")} />
      </SafeAreaView>
    );
  }

  if (result) {
    const chosen = result.matched.filter((m) => !excluded.has(m.media.id)).length;
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.summary}>
            {result.matched.length} içerik bulundu{result.unmatched ? ` · ${result.unmatched} tanesi eşleşmedi` : ""}.
            Eklemek istemediklerinin işaretini kaldır. Kütüphanende zaten olanların durumu güncellenir.
          </Text>
          {ORDER.map((st) => {
            const list = result.matched.filter((m) => m.status === st);
            if (list.length === 0) return null;
            return (
              <View key={st} style={styles.block}>
                <Text style={styles.sectionTitle}>
                  {libraryStatusLabel("movie", st)} <Text style={styles.count}>{list.length}</Text>
                </Text>
                {list.map((m) => {
                  const on = !excluded.has(m.media.id);
                  return (
                    <Pressable key={m.media.id} onPress={() => toggle(m.media.id)}>
                      <View style={styles.itemRow}>
                        <View style={[styles.flex, !on && styles.dim]}>
                          <MediaRow
                            item={m.media}
                            footer={
                              m.rating ? <Text style={styles.myRating}>Senin puanın: ★ {m.rating}/10</Text> : undefined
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
          <Button title={chosen ? `${chosen} içeriği ekle` : "Seçili içerik yok"} onPress={save} loading={saving} />
        </View>
      </SafeAreaView>
    );
  }

  const ready =
    source === "anilist" ? user.trim().length >= 2 : source === "paste" ? pasted.trim().length >= 2 : !!entries?.length;
  const pasteCount = source === "paste" ? parsePastedList(pasted, pasteStatus).length : 0;

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabScroll}
          contentContainerStyle={styles.tabs}
        >
          {SOURCES.map((s) => (
            <Pressable key={s.key} onPress={() => reset(s.key)} style={[styles.tab, source === s.key && styles.tabOn]}>
              <Text style={[styles.tabText, source === s.key && styles.tabTextOn]}>{s.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.card}>
          {guide.steps.map((step, i) => (
            <View key={step} style={styles.step}>
              <Text style={styles.stepNo}>{i + 1}</Text>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
          <Pressable onPress={() => WebBrowser.openBrowserAsync(guide.url)} style={styles.linkRow} hitSlop={6}>
            <Ionicons name="open-outline" size={16} color={colors.accent} />
            <Text style={styles.link}>{guide.urlLabel}</Text>
          </Pressable>
          <Text style={styles.note}>{guide.note}</Text>
        </View>

        {source === "anilist" ? (
          <TextField placeholder="AniList kullanıcı adı" value={user} onChangeText={setUser} autoCapitalize="none" />
        ) : source === "paste" ? (
          <View style={styles.pasteBlock}>
            <TextField
              placeholder={"Kızıl Goncalar (2023)\nThe Last of Us\nOppenheimer 2023"}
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
            {pasteCount ? <Text style={styles.note}>{pasteCount} ad bulundu.</Text> : null}
          </View>
        ) : (
          <Text style={styles.privacy}>
            Dosya telefonunda okunur; sunucuya yalnızca ad, yıl ve kimlikler eşleştirme için gönderilir.
          </Text>
        )}

        {busy ? <ActivityIndicator color={colors.accent} /> : null}
        {entries ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dosyada {entries.length} içerik bulundu</Text>
            <Text style={styles.note}>
              {ORDER.map((st) => {
                const n = entries.filter((e) => e.status === st).length;
                return n ? `${libraryStatusLabel("movie", st)}: ${n}` : null;
              })
                .filter(Boolean)
                .join(" · ")}
              {entries.length >= MAX_ENTRIES ? ` (en fazla ${MAX_ENTRIES})` : ""}
            </Text>
          </View>
        ) : null}
        {progress !== null ? (
          <View style={styles.progress}>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
            <Text style={styles.note}>Eşleştiriliyor… %{Math.round(progress * 100)}</Text>
          </View>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </ScrollView>

      <View style={styles.footer}>
        {ready ? (
          <Button
            title={source === "anilist" ? "Listeyi getir" : "Eşleştir"}
            onPress={run}
            loading={progress !== null}
          />
        ) : source !== "anilist" && source !== "paste" ? (
          <Button title="Dosya seç" onPress={pick} loading={busy} />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  content: { padding: 20, paddingTop: 100, gap: 14, paddingBottom: 30 },
  flex: { flex: 1 },
  tabScroll: { flexGrow: 0, flexShrink: 0 },
  tabs: { gap: 8 },
  tab: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 8 },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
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
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 8 },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dim: { opacity: 0.35 },
  pasteBlock: { gap: 10 },
  pasteInput: { minHeight: 160, textAlignVertical: "top" },
  statusRow: { flexDirection: "row", gap: 8 },
  myRating: { color: "#FBBF24", fontSize: 12, fontWeight: "700" },
  doneText: { color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" },
});
