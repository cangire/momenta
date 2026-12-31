import Ionicons from "@expo/vector-icons/Ionicons";
import { isSquareCover, type SearchResult } from "@momenta/shared";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { Button, ErrorText } from "@/components/form";
import { MediaSearchSheet } from "@/components/media-link-picker";
import { Pressable } from "@/components/pressable";
import { TasteResult } from "@/components/taste-result";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { useHiddenTypes } from "@/lib/content-types";
import { importLibraryEntries } from "@/lib/library";
import { takeFindFriendsPrompt } from "@/lib/find-friends";
import { useAuth } from "@/providers/auth-provider";
import { getPopularPicks, type PickShelf } from "@/lib/popular-picks";
import { trackEvent } from "@/lib/usage";
import { t } from "@/lib/i18n";

/** İlk girişte önerilen seçim sayısı; daha azıyla da devam edilir. */
const FIRST_GOAL = 5;
/** Rafta ilk görünen eser sayısı; gerisi "Daha fazla" ile. */
const ROW_ITEMS = 6;

const titles = (): Record<string, string> => ({
  movies: t("taste.movies"),
  local: t("taste.local"),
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
 * Zevkini tanıyalım: herkesin bildiği eserlerden sevdiklerini seç; "sevdim" (bitti, 9/10) olarak eklenir ve
 * "Bunlar ilgini çekebilir" önerileri ilk günden kişiselleşir. Yeni kullanıcının ilk adımı (`first=1`): seçince
 * kütüphanesini ve ona göre önerileri hemen görür; arkadaş bulma oradaki düğmede.
 */
export default function TasteScreen() {
  const userId = useAuth().session?.user.id;
  const first = useLocalSearchParams<{ first?: string }>().first === "1";
  const [shelves, setShelves] = useState<PickShelf[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // İlk girişte kaydedilen seçimler: dolunca sonuç ekranı gelir.
  const [result, setResult] = useState<SearchResult[] | null>(null);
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
  const showVideoImport = !hidden.has("movie") || !hidden.has("tv") || !hidden.has("book");
  const showMusicImport = !hidden.has("music");
  const hiddenKey = [...hidden].sort().join(",");

  useEffect(() => {
    let cancelled = false;
    getPopularPicks(new Set(hiddenKey ? hiddenKey.split(",") : []))
      .then((s) => !cancelled && setShelves(s))
      .catch(() => {
        if (cancelled) return;
        setShelves([]);
        setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hiddenKey]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const expand = (key: string) => setExpanded((prev) => new Set(prev).add(key));

  function pickFound(m: SearchResult) {
    const listed = visibleShelves.some((s) => s.items.some((i) => i.id === m.id));
    if (!listed && !found.some((i) => i.id === m.id)) setFound((l) => [m, ...l]);
    // Rafın kapalı kısmındaysa aç: seçtiği görünsün.
    const shelf = visibleShelves.find((s) => s.items.slice(ROW_ITEMS).some((i) => i.id === m.id));
    if (shelf) expand(shelf.key);
    toggle(m.id);
  }
  const rows = [
    ...(found.length ? [{ key: "found", title: t("taste.found"), items: found, more: false }] : []),
    ...visibleShelves.map((s) => {
      const open = expanded.has(s.key);
      return {
        key: s.key,
        title: titles()[s.key],
        items: open ? s.items : s.items.slice(0, ROW_ITEMS),
        more: !open && s.items.length > ROW_ITEMS,
      };
    }),
  ];

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  // Geldiği yere (çoğunlukla ana sayfa) dön: öneriler artık seçimlere göre. Yeni kullanıcıda önce bir kez
  // "Arkadaşlarını bul" (kimseyi takip etmeyenin akışı boş kalıyor); atlasa da gösterilir.
  async function leave() {
    if (userId && (await takeFindFriendsPrompt(userId))) {
      router.replace({ pathname: "/find-friends", params: { first: "1" } });
      return;
    }
    close();
  }

  // Sonuç ekranından: "Arkadaşlarını bul" düğmesi orada olduğu için kendiliğinden bir daha açılmaz.
  async function finish(friends: boolean) {
    if (userId) await takeFindFriendsPrompt(userId);
    if (friends) router.replace({ pathname: "/find-friends", params: { first: "1" } });
    else close();
  }

  function skip() {
    if (first) trackEvent("action:first.skipped");
    void leave();
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await importLibraryEntries([...picked].map((mediaId) => ({ mediaId, status: "completed", rating: 9 })));
      if (first) {
        trackEvent("action:first.saved");
        setResult([...found, ...visibleShelves.flatMap((s) => s.items)].filter((i) => picked.has(i.id)));
        return;
      }
      await leave();
    } catch {
      setError(t("taste.saveFailed"));
      setSaving(false);
    }
  }

  if (result) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <TasteResult picks={result} onFriends={() => void finish(true)} onDone={() => void finish(false)} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t(first ? "taste.leadFirst" : "taste.lead")}</Text>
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
            {s.more ? (
              <Pressable
                testID={`more-${s.key}`}
                onPress={() => expand(s.key)}
                style={styles.more}
                accessibilityRole="button"
              >
                <Text style={styles.moreText}>{t("taste.more")}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {loadFailed ? <Text style={styles.lead}>{t("taste.loadFailed")}</Text> : null}
        {/* Tek tek eser seçmek istemeyen: birkaç türe dokunarak başlar. */}
        {first ? (
          <Pressable
            onPress={() => router.replace({ pathname: "/genres", params: { first: "1" } })}
            style={styles.more}
            accessibilityRole="button"
          >
            <Text style={styles.moreText}>{t("taste.byGenre")}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button
          title={
            first
              ? picked.size >= FIRST_GOAL
                ? t("common.continue")
                : t("taste.progress", { count: picked.size, goal: FIRST_GOAL })
              : picked.size > 0
                ? t("taste.saveLoved", { count: picked.size })
                : t("taste.pickSome")
          }
          disabled={picked.size === 0}
          onPress={save}
          loading={saving}
        />
        <Pressable onPress={skip} style={styles.skip} hitSlop={8}>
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
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 30 },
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
  section: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 10 },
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
  more: { minHeight: 44, justifyContent: "center", marginTop: 4 },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: "700" },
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
