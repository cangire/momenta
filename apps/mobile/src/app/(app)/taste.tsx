import Ionicons from "@expo/vector-icons/Ionicons";
import { isSquareCover, type SearchResult } from "@momenta/shared";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { Button, ErrorText } from "@/components/form";
import { MediaSearchSheet } from "@/components/media-link-picker";
import { colors } from "@/constants/colors";
import { useHiddenTypes } from "@/lib/content-types";
import { importLibraryEntries } from "@/lib/library";
import { takeFindFriendsPrompt } from "@/lib/find-friends";
import { useAuth } from "@/providers/auth-provider";
import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

/** İlk girişte istenen seçim sayısı: öneriler ve Akış bundan azıyla kişiselleşmiyor. "Şimdilik geç" hep açık. */
const FIRST_GOAL = 5;

interface Shelf {
  key: string;
  title: string;
  items: SearchResult[];
}

const titles = (): Record<string, string> => ({
  movies: t("taste.movies"),
  tv: t("taste.tv"),
  anime: t("taste.anime"),
  manga: t("taste.manga"),
  novels: t("taste.novels"),
  games: t("taste.games"),
  books: t("taste.books"),
  music: t("taste.music"),
  podcasts: t("taste.podcasts"),
});

/**
 * Zevkini tanıyalım: popüler içeriklerden sevdiklerini seç; "sevdim" (bitti, 9/10) olarak eklenir ve
 * "Bunlar ilgini çekebilir" önerileri ilk günden kişiselleşir.
 */
export default function TasteScreen() {
  const userId = useAuth().session?.user.id;
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const first = useLocalSearchParams<{ first?: string }>().first === "1";
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Listede olmayan sevdiği: aramadan eklenenler en üstte ayrı rafta durur.
  const [found, setFound] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // İlk girişte kapattığı türler (novel, podcast...) burada da gelmez; boş kalan raf kalkar.
  const hidden = useHiddenTypes();
  const visibleShelves = (shelves ?? [])
    .map((s) => ({ ...s, items: s.items.filter((i) => !hidden.has(i.type)) }))
    .filter((s) => s.items.length > 0);
  const showVideoImport = !hidden.has("movie") || !hidden.has("tv");
  const showMusicImport = !hidden.has("music");

  useEffect(() => {
    let cancelled = false;
    supabase.functions.invoke<{ shelves: Shelf[] }>("home").then(({ data }) => {
      if (cancelled) return;
      setShelves((data?.shelves ?? []).filter((s) => titles()[s.key]));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function pickFound(m: SearchResult) {
    const listed = visibleShelves.some((s) => s.items.slice(0, 9).some((i) => i.id === m.id));
    if (!listed && !found.some((i) => i.id === m.id)) setFound((l) => [m, ...l]);
    toggle(m.id);
  }
  const missing = (first ? FIRST_GOAL : 1) - picked.size;
  const rows = [
    ...(found.length ? [{ key: "found", title: t("taste.found"), items: found }] : []),
    ...visibleShelves.map((s) => ({ key: s.key, title: titles()[s.key], items: s.items.slice(0, 9) })),
  ];

  // Geldiği yere (çoğunlukla ana sayfa) dön: öneriler artık seçimlere göre. Yeni kullanıcıda önce bir kez
  // "Arkadaşlarını bul" (kimseyi takip etmeyenin akışı boş kalıyor); atlasa da gösterilir.
  async function leave() {
    if (userId && (await takeFindFriendsPrompt(userId))) {
      router.replace({ pathname: "/find-friends", params: { first: "1" } });
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await importLibraryEntries([...picked].map((mediaId) => ({ mediaId, status: "completed", rating: 9 })));
      await leave();
    } catch {
      setError(t("taste.saveFailed"));
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("taste.lead")}</Text>
        <Pressable onPress={() => setSearching(true)} style={styles.search} accessibilityRole="button">
          <Ionicons name="search" size={18} color={colors.accent} />
          <Text style={styles.searchText}>{t("taste.search")}</Text>
        </Pressable>
        {/* Başka bir uygulamada geçmişi olan için daha hızlı yol: toplu aktarma. */}
        <View style={styles.imports}>
          <Text style={styles.importsLabel}>{t("taste.importLead")}</Text>
          <View style={styles.importRow}>
            {showVideoImport ? (
              <Link href="/video-import" asChild>
                <Pressable style={styles.importChip}>
                  <Ionicons name="film" size={15} color="#E50914" />
                  <Text style={styles.importChipText}>{t("taste.importVideo")}</Text>
                </Pressable>
              </Link>
            ) : null}
            {showMusicImport ? (
              <Link href="/music-import" asChild>
                <Pressable style={styles.importChip}>
                  <Ionicons name="musical-notes" size={15} color="#1DB954" />
                  <Text style={styles.importChipText}>{t("taste.importMusic")}</Text>
                </Pressable>
              </Link>
            ) : null}
          </View>
        </View>
        {shelves === null ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
        {rows.map((s) => (
          <View key={s.key} style={styles.block}>
            <Text style={styles.section}>{s.title}</Text>
            <View style={styles.grid}>
              {s.items.map((item) => {
                const on = picked.has(item.id);
                const square = isSquareCover(item.type);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => toggle(item.id)}
                    accessibilityState={{ selected: on }}
                    style={styles.cell}
                  >
                    <View>
                      {item.posterUrl ? (
                        <PosterImage
                          source={item.posterUrl}
                          title={item.title}
                          type={item.type}
                          style={[styles.poster, square && styles.square, on && styles.posterOn]}
                          contentFit="cover"
                        />
                      ) : (
                        <FallbackCover title={item.title} type={item.type} width={100} height={square ? 100 : 150} />
                      )}
                      {on ? (
                        <View style={styles.check}>
                          <Ionicons name="heart" size={18} color={colors.text} />
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button
          title={
            missing <= 0
              ? t("taste.saveLoved", { count: picked.size })
              : first
                ? t("taste.pickMore", { count: missing })
                : t("taste.pickSome")
          }
          disabled={missing > 0}
          onPress={save}
          loading={saving}
        />
        <Pressable onPress={() => void leave()} style={styles.skip} hitSlop={8}>
          <Text style={styles.skipText}>{t("taste.skip")}</Text>
        </Pressable>
      </View>
      {searching ? (
        <MediaSearchSheet
          title={t("taste.search")}
          picked={picked}
          onPick={pickFound}
          onClose={() => setSearching(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 30 },
  lead: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  searchText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  spinner: { marginTop: 30 },
  block: { marginTop: 18 },
  section: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: 100 },
  poster: { width: 100, height: 150, borderRadius: 10, backgroundColor: colors.surface },
  square: { height: 100 },
  posterOn: { opacity: 0.55 },
  check: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accentFill,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 12, fontWeight: "600", marginTop: 4 },
  skip: { alignSelf: "center", padding: 4 },
  skipText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  imports: { gap: 8, marginTop: 4 },
  importsLabel: { color: colors.textMuted, fontSize: 13 },
  importRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  importChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  importChipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
