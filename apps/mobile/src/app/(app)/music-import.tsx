import Ionicons from "@expo/vector-icons/Ionicons";
import type { LibraryStatus, SearchResult } from "@momenta/shared";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { saveLibraryEntries } from "@/lib/library";
import { LIMITS, matchLibrary, parseLibraryFile, type MatchResult, type ParsedLibrary } from "@/lib/music-import";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

type Source = "spotify" | "youtube";

const GUIDE: Record<Source, { title: string; steps: string[]; url: string; urlLabel: string; wait: string }> = {
  spotify: {
    title: "Spotify",
    steps: [
      "Aşağıdaki bağlantıdan Spotify hesabına gir: Hesap → Gizlilik ayarları.",
      "“Verilerini indir” bölümünde yalnızca “Hesap verileri”ni seç ve iste.",
      "Spotify e-postayla bir indirme bağlantısı gönderir (genelde birkaç gün sürer).",
      "İnen my_spotify_data.zip dosyasını buradan seç; zip'i açmana gerek yok.",
    ],
    url: "https://www.spotify.com/account/privacy/",
    urlLabel: "Spotify gizlilik sayfası",
    wait: "Kayıtlı şarkılar, albümler, takip ettiğin sanatçılar, podcastler ve çalma listelerin aktarılır.",
  },
  youtube: {
    title: "YouTube Music",
    steps: [
      "Aşağıdaki bağlantıdan Google Takeout'u aç.",
      "“Tümünün seçimini kaldır”a dokun, yalnızca “YouTube ve YouTube Music”i işaretle.",
      "“Tüm YouTube verileri dahil” düğmesinden yalnızca “müzik”i seç, dışa aktarmayı oluştur.",
      "Hazır olunca (genelde dakikalar) inen zip dosyasını buradan seç.",
    ],
    url: "https://takeout.google.com/",
    urlLabel: "Google Takeout",
    wait: "YouTube Music kitaplığındaki şarkılar aktarılır.",
  },
};

const STATUS_OPTIONS: { status: LibraryStatus; label: string }[] = [
  { status: "completed", label: "Dinledim" },
  { status: "in_progress", label: "Dinliyorum" },
  { status: "planned", label: "Dinleyeceğim" },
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
    setReading(true);
    setParsed(null);
    setMatch(null);
    try {
      const lib = await parseLibraryFile(res.assets[0]);
      if (lib.files.length === 0) {
        setError(
          source === "spotify"
            ? "Bu dosyada Spotify kitaplığı bulunamadı. my_spotify_data.zip ya da içindeki YourLibrary.json dosyasını seç."
            : "Bu dosyada YouTube Music kitaplığı bulunamadı. Takeout zip'ini ya da içindeki müzik kitaplığı CSV'sini seç.",
        );
      } else setParsed(lib);
    } catch {
      setError("Dosya okunamadı. Zip, JSON ya da CSV dosyası seç.");
    } finally {
      setReading(false);
    }
  }

  async function runMatch() {
    if (!parsed) return;
    setError(null);
    setProgress(0);
    try {
      setMatch(await matchLibrary(parsed, setProgress));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eşleştirme yapılamadı.");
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
      await saveLibraryEntries(
        userId,
        media.map((m) => m.id),
        { status, owned: false, ownedPlatform: null },
      );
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
      setDone(`${media.length} içerik kütüphanene eklendi${followed ? `, ${followed} sanatçı takip edildi` : ""}.`);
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

  // ---------------------------------------------------------------- sonuç
  if (done) {
    return (
      <SafeAreaView style={styles.center} edges={["bottom"]}>
        <Ionicons name="checkmark-circle" size={56} color="#34D399" />
        <Text style={styles.doneText}>{done}</Text>
        <Button title="Kütüphaneme git" onPress={() => router.replace("/library")} />
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------- inceleme
  if (match) {
    const sections: { title: string; items: SearchResult[] }[] = [
      { title: "Albümler", items: match.albums },
      { title: "Şarkılar", items: match.tracks },
      { title: "Podcastler", items: match.shows },
    ].filter((s) => s.items.length > 0);
    const selectedCount = [...match.albums, ...match.tracks, ...match.shows].filter((m) => !excluded.has(m.id)).length;
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.summary}>
            {match.albums.length + match.tracks.length + match.shows.length} içerik bulundu
            {match.unmatched ? ` · ${match.unmatched} tanesi eşleşmedi` : ""}. Eklemek istemediklerinin işaretini
            kaldır.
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
                  {match.artists.length} sanatçıyı takip et (yeni albüm çıkınca haber ver)
                </Text>
              </Pressable>
              {followArtists ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.artists}>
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

          {sections.map((s) => (
            <View key={s.title} style={styles.block}>
              <Text style={styles.sectionTitle}>
                {s.title} <Text style={styles.count}>{s.items.length}</Text>
              </Text>
              {s.items.map((m) => {
                const on = !excluded.has(m.id);
                return (
                  <Pressable key={m.id} onPress={() => toggle(m.id)}>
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
              })}
            </View>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.statusRow}>
            {STATUS_OPTIONS.map((o) => (
              <Pressable
                key={o.status}
                onPress={() => setStatus(o.status)}
                style={[styles.chip, status === o.status && styles.chipOn]}
              >
                <Text style={[styles.chipText, status === o.status && styles.chipTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
          <ErrorText>{error}</ErrorText>
          <Button
            title={selectedCount ? `${selectedCount} içeriği ekle` : "Seçili içerik yok"}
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
          <Text style={styles.cardTitle}>{guide.title} verini nasıl alırsın?</Text>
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
          <Text style={styles.note}>{guide.wait}</Text>
        </View>

        <Text style={styles.privacy}>
          Dosya telefonunda okunur; sunucuya yalnızca şarkı, albüm, podcast ve sanatçı adları eşleştirme için
          gönderilir.
        </Text>

        {reading ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}

        {parsed ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dosyada bulunanlar</Text>
            <Text style={styles.stepText}>
              {[
                parsed.albums.length && `${parsed.albums.length} albüm`,
                parsed.tracks.length && `${parsed.tracks.length} şarkı`,
                parsed.shows.length && `${parsed.shows.length} podcast`,
                parsed.artists.length && `${parsed.artists.length} sanatçı`,
              ]
                .filter(Boolean)
                .join(" · ") || "Hiç içerik yok"}
            </Text>
            {parsed.tracks.length >= LIMITS.tracks ? (
              <Text style={styles.note}>Çok büyük kitaplıklarda ilk {LIMITS.tracks} şarkı aktarılır.</Text>
            ) : null}
            {progress !== null ? (
              <View style={styles.progressBlock}>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
                </View>
                <Text style={styles.note}>
                  Eşleştiriliyor… %{Math.round(progress * 100)} ({total} öğe, birkaç dakika sürebilir)
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <ErrorText>{error}</ErrorText>
      </ScrollView>

      <View style={styles.footer}>
        {parsed && total > 0 ? (
          <Button title="Eşleştir" onPress={runMatch} loading={progress !== null} />
        ) : (
          <Button title="Dosya seç" onPress={pick} loading={reading} />
        )}
        {parsed ? (
          <Pressable onPress={pick} style={styles.secondary} hitSlop={6}>
            <Text style={styles.link}>Başka dosya seç</Text>
          </Pressable>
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
  tabs: { flexDirection: "row", gap: 8 },
  tab: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 8 },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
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
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 8 },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dim: { opacity: 0.35 },
  followRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  followText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  artists: { gap: 12, paddingVertical: 6 },
  artist: { width: 64, alignItems: "center", gap: 4 },
  artistName: { color: colors.textSoft, fontSize: 11, textAlign: "center" },
  statusRow: { flexDirection: "row", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
  doneText: { color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" },
});
