import Ionicons from "@expo/vector-icons/Ionicons";
import { listPerfClip } from "@/lib/list-perf";
import {
  LIBRARY_SECTION_ORDER,
  MEDIA_TYPES,
  librarySectionOf,
  type LibraryItem,
  type LibrarySection,
  type MediaType,
} from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { EmptyLibrary } from "@/components/empty-library";
import { useMediaMenu } from "@/components/media-menu";
import { TextField } from "@/components/form";
import { LibraryPoster, type ProgressHandler } from "@/components/library-poster";
import { QuickReviewSheet } from "@/components/quick-review-sheet";
import { SteamCard } from "@/components/steam-card";
import { XboxCard } from "@/components/xbox-card";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { syncLibrary } from "@/lib/library-sync";
import { getLibrarySort, type LibrarySort, setLibrarySort, sortLibrary } from "@/lib/library-sort";
import { supabase } from "@/lib/supabase";
import { useOpenTime } from "@/lib/open-time";
import { useAuth } from "@/providers/auth-provider";
import { librarySectionLabels, mediaTypeLabels } from "@/lib/labels";
import { dateLocale, t } from "@/lib/i18n";

type TypeFilter = "all" | MediaType;
type SectionFilter = "all" | LibrarySection;

/** "Hepsi" görünümünde her bölüm rafındaki kart sayısı. */
const PREVIEW = 15;
const COLUMNS = 3;
const GAP = 10;
const SHELF_CARD = 108;
/** Tek bölüm seçiliyken kaydırdıkça eklenen kayıt sayısı. */
const PAGE = 30;

const normalize = (s: string) => s.toLocaleLowerCase(dateLocale()).normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Bölüm çipleri için kısa adlar. */
const sectionShort = (): Record<LibrarySection, string> => ({
  in_progress: t("library.short.in_progress"),
  playing: t("library.short.playing"),
  listening: t("library.short.listening"),
  backlog: t("library.short.backlog"),
  wishlist: t("library.short.wishlist"),
  completed: t("library.short.completed"),
  dropped: t("library.short.dropped"),
});

export default function LibraryScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useOpenTime("library", items !== null);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [statusOpen, setStatusOpen] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>("all");
  // Son güncellenen (varsayılan) ⇄ son eklenen; seçim cihazda hatırlanır.
  const [sort, setSort] = useState<LibrarySort>("updated");
  useEffect(() => {
    let cancelled = false;
    void getLibrarySort().then((s) => !cancelled && setSort(s));
    return () => {
      cancelled = true;
    };
  }, []);
  const toggleSort = () => {
    const next: LibrarySort = sort === "updated" ? "added" : "updated";
    setSort(next);
    void setLibrarySort(next);
  };
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [showLinks, setShowLinks] = useState<boolean | null>(null);
  const { width } = useWindowDimensions();
  // Karttaki + ile son bölüme gelinip bitirildiyse ve yorum yoksa: "Nasıldı?"
  const [askReview, setAskReview] = useState<LibraryItem | null>(null);

  // Kart üzerindeki − / + : listeyi yerinde günceller; bitince içerik "Bitti" rafına geçer.
  const onProgress: ProgressHandler = (item, progress, done) => {
    setItems((prev) =>
      prev
        ? prev.map((i) =>
            i.media.id === item.media.id
              ? {
                  ...i,
                  progress,
                  ...(done ? { status: "completed" as const, updatedAt: new Date().toISOString() } : {}),
                }
              : i,
          )
        : prev,
    );
    if (done && userId) {
      supabase
        .from("reviews")
        .select("id")
        .eq("user_id", userId)
        .eq("media_id", item.media.id)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) setAskReview(item);
        });
    }
  };

  // Yükler; dönen fonksiyon bekleyen isteğin sonucunu yok sayar.
  const load = useCallback(() => {
    if (!userId) return;
    let cancelled = false;
    syncLibrary(userId)
      .then((data) => {
        if (cancelled) return;
        setItems(data);
        setError(null);
      })
      .catch(() => !cancelled && setError(t("library.loadFailed")));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Sekmeye her dönüldüğünde yenile — detay sayfasında yapılan değişiklikler görünsün.
  useFocusEffect(load);
  const media = useMediaMenu(load);

  function selectSection(next: SectionFilter) {
    setSectionFilter(next);
    setLimit(PAGE);
  }

  const all = sortLibrary(items ?? [], sort);
  const availableTypes = MEDIA_TYPES.filter((mt) => all.some((i) => i.media.type === mt));
  const activeType: TypeFilter = typeFilter !== "all" && !availableTypes.includes(typeFilter) ? "all" : typeFilter;
  const q = normalize(query.trim());
  const visible = all.filter(
    (i) =>
      (activeType === "all" || i.media.type === activeType) &&
      (!q || normalize(i.media.title).includes(q) || normalize(i.media.originalTitle ?? "").includes(q)),
  );
  const countBySection = (key: LibrarySection) => visible.filter((i) => librarySectionOf(i) === key).length;
  const availableSections = LIBRARY_SECTION_ORDER.filter((key) => countBySection(key) > 0);
  const activeSection: SectionFilter =
    sectionFilter !== "all" && !availableSections.includes(sectionFilter) ? "all" : sectionFilter;

  // Tümü: her bölümden kısa ön izleme ("Tümünü gör" ile o bölüme geçilir).
  // Tek bölüm: kaydırdıkça yüklenen tam liste. Arama varken eşleşmelerin hepsi.
  const sections = LIBRARY_SECTION_ORDER.filter((key) => activeSection === "all" || key === activeSection)
    .map((key) => {
      const matching = visible.filter((i) => librarySectionOf(i) === key);
      // Oynadıklarım: en çok oynanan önce (son eklenen seçiliyse ona uyulur).
      if (key === "playing" && sort === "updated") matching.sort((x, y) => (y.playtimeMinutes ?? 0) - (x.playtimeMinutes ?? 0));
      const shown = q ? matching.length : activeSection === "all" ? PREVIEW : limit;
      return { key, title: librarySectionLabels()[key], total: matching.length, data: matching.slice(0, shown) };
    })
    .filter((s) => s.total > 0);

  const header = (
    <View style={styles.header}>
      {all.length > 10 ? (
        <TextField
          placeholder={t("library.searchPlaceholder")}
          value={query}
          onChangeText={setQuery}
          style={styles.search}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
      ) : null}

      {/* Tek satır: durum seçici (açılır menü) + tür çipleri. Eskiden iki sıra çip ekranın üstünü dolduruyordu. */}
      {availableTypes.length > 1 || availableSections.length > 1 ? (
        <ChipRow
          options={availableTypes.length > 1 ? (["all", ...availableTypes] as TypeFilter[]) : []}
          selected={activeType}
          label={(f) => (f === "all" ? t("library.all") : mediaTypeLabels()[f])}
          count={(f) => (f === "all" ? all.length : all.filter((i) => i.media.type === f).length)}
          onSelect={setTypeFilter}
          leading={
            <>
              {availableSections.length > 1 ? (
                <Pressable
                  onPress={() => setStatusOpen(true)}
                  style={[styles.chip, styles.statusChip, activeSection !== "all" && styles.chipSelected]}
                >
                  <Ionicons name="options-outline" size={15} color={colors.text} />
                  <Text style={[styles.chipText, activeSection !== "all" && styles.chipTextSelected]}>
                    {activeSection === "all" ? t("library.status") : sectionShort()[activeSection]}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={toggleSort}
                style={[styles.chip, styles.statusChip]}
                accessibilityRole="button"
                accessibilityLabel={t("library.sortLabel", { sort: t(`library.sort.${sort}`) })}
                testID="library-sort"
              >
                <Ionicons name="swap-vertical" size={15} color={colors.text} />
                <Text style={styles.chipText}>{t(`library.sort.${sort}`)}</Text>
              </Pressable>
            </>
          }
        />
      ) : null}

      <Modal visible={statusOpen} transparent animationType="fade" onRequestClose={() => setStatusOpen(false)}>
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setStatusOpen(false)}
          accessible={false}
          onAccessibilityEscape={() => setStatusOpen(false)}
        >
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{t("library.status")}</Text>
            {(["all", ...availableSections] as SectionFilter[]).map((sec) => (
              <Pressable
                key={sec}
                onPress={() => {
                  selectSection(sec);
                  setStatusOpen(false);
                }}
                style={styles.sheetRow}
              >
                <Text style={[styles.sheetText, sec === activeSection && styles.sheetTextOn]}>
                  {sec === "all" ? t("library.everything") : sectionShort()[sec]}
                </Text>
                <Text style={styles.sheetCount}>{sec === "all" ? visible.length : countBySection(sec)}</Text>
                {sec === activeSection ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );

  // Hesap bağlantıları (Steam, Xbox, müzik aktarma): kütüphane boşken açık, doluyken katlı.
  const linksOpen = showLinks ?? all.length === 0;
  const links = (
    <View style={styles.linksBlock}>
      <Pressable onPress={() => setShowLinks(!linksOpen)} style={styles.linksHeader} hitSlop={6}>
        <Ionicons name="link" size={16} color={colors.accent} />
        <Text style={styles.linksTitle}>{t("library.accountLinks")}</Text>
        <View style={styles.linksIcons}>
          <Ionicons name="logo-steam" size={15} color={colors.textMuted} />
          <Ionicons name="logo-xbox" size={15} color={colors.textMuted} />
          <Ionicons name="film" size={15} color={colors.textMuted} />
          <Ionicons name="musical-notes" size={15} color={colors.textMuted} />
        </View>
        <Ionicons name={linksOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.textMuted} />
      </Pressable>
      {linksOpen ? (
        <>
          <SteamCard onSynced={load} />
          <XboxCard onSynced={load} />
          {/* Netflix, Letterboxd, IMDb, AniList, MyAnimeList: dosyadan ya da kullanıcı adıyla. */}
          <Link href="/video-import" asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.importCard}>
                <Ionicons name="film" size={22} color="#E50914" />
                <View style={styles.importInfo}>
                  <Text style={styles.importTitle}>{t("library.importVideo")}</Text>
                  <Text style={styles.importSub}>Netflix, Letterboxd, IMDb, AniList, MyAnimeList, Goodreads, StoryGraph</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          </Link>
          {/* Spotify / YouTube Music: API sınırları yüzünden hesap bağlama yerine dosyadan aktarma. */}
          <Link href="/music-import" asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.importCard}>
                <Ionicons name="musical-notes" size={22} color="#1DB954" />
                <View style={styles.importInfo}>
                  <Text style={styles.importTitle}>{t("library.importMusic")}</Text>
                  <Text style={styles.importSub}>{t("library.importMusicSub")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          </Link>
        </>
      ) : null}
    </View>
  );

  const status =
    items === null && !error ? (
      <ActivityIndicator color={colors.accent} style={styles.spinner} />
    ) : error ? (
      <Text style={styles.message}>{error}</Text>
    ) : items !== null && items.length === 0 ? (
      <EmptyLibrary />
    ) : q && sections.length === 0 ? (
      <Text style={styles.message}>{t("library.noMatch")}</Text>
    ) : null;

  // Izgara: tek bölüm seçiliyken ya da arama yapılırken.
  const gridMode = activeSection !== "all" || !!q;
  const gridItems = gridMode ? sections.flatMap((s) => s.data) : [];
  const gridTotal = gridMode ? sections.reduce((n, s) => n + s.total, 0) : 0;
  const cell = Math.floor((width - 40 - GAP * (COLUMNS - 1)) / COLUMNS);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.headingRow}>
        <Text style={styles.heading}>{t("library.heading")}</Text>
        <Link href="/bulk-add" asChild>
          <Pressable style={styles.bulkButton} hitSlop={6}>
            <Text style={styles.bulkText}>{t("library.bulkAdd")}</Text>
          </Pressable>
        </Link>
      </View>
      {/* Arama ve filtreler sabit: uzun listede yukarı kaydırmak gerekmez. */}
      {header}

      {gridMode ? (
        <FlatList
          {...listPerfClip}
          key="grid"
          data={gridItems}
          numColumns={COLUMNS}
          keyExtractor={(item) => item.media.id}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.list}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              {status}
              {!q && sections[0] ? (
                <Text style={styles.sectionHeader}>
                  {sections[0].title} <Text style={styles.sectionCount}>{sections[0].total}</Text>
                </Text>
              ) : null}
            </>
          }
          // Sona yaklaşınca devamını göster.
          onEndReached={() => {
            if (!q && gridItems.length < gridTotal) setLimit((l) => l + PAGE);
          }}
          onEndReachedThreshold={0.5}
          renderItem={({ item }) => (
            <LibraryPoster
              item={item}
              width={cell}
              showStatus={!!q}
              onProgress={onProgress}
              onLongPress={() =>
                media.open({
                  id: item.media.id,
                  type: item.media.type,
                  title: item.media.title,
                  ytKind: item.media.ytKind,
                })
              }
            />
          )}
        />
      ) : (
        <FlatList
          {...listPerfClip}
          key="shelves"
          data={sections}
          keyExtractor={(s) => s.key}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <>
              {links}
              {status}
            </>
          }
          renderItem={({ item: section }) => (
            <View style={styles.shelf}>
              <View style={styles.shelfHeader}>
                <Text style={styles.sectionHeaderInline}>
                  {section.title} <Text style={styles.sectionCount}>{section.total}</Text>
                </Text>
                {section.total > section.data.length ? (
                  <Pressable onPress={() => selectSection(section.key)} hitSlop={8}>
                    <Text style={styles.moreText}>{t("library.allArrow")}</Text>
                  </Pressable>
                ) : null}
              </View>
              <FlatList
                horizontal
                data={section.data}
                keyExtractor={(i) => i.media.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.shelfRow}
                renderItem={({ item }) => (
                  <LibraryPoster
                    item={item}
                    width={SHELF_CARD}
                    onProgress={onProgress}
                    onLongPress={() =>
                      media.open({
                        id: item.media.id,
                        type: item.media.type,
                        title: item.media.title,
                        ytKind: item.media.ytKind,
                      })
                    }
                  />
                )}
              />
            </View>
          )}
        />
      )}
      {askReview ? (
        <QuickReviewSheet
          visible
          mediaId={askReview.media.id}
          title={askReview.media.title}
          initialRating={askReview.rating}
          onClose={() => setAskReview(null)}
          onSaved={load}
        />
      ) : null}
      {media.menu}
    </SafeAreaView>
  );
}

function ChipRow<T extends string>({
  options,
  selected,
  label,
  count,
  onSelect,
  small,
  leading,
}: {
  options: T[];
  selected: T;
  label: (o: T) => string;
  count: (o: T) => number;
  onSelect: (o: T) => void;
  small?: boolean;
  /** Çiplerin başında gösterilecek öğe (ör. durum menüsü). */
  leading?: ReactNode;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.chipScroll}
      contentContainerStyle={styles.chips}
    >
      {leading}
      {options.map((o) => {
        const isSelected = o === selected;
        return (
          <Pressable
            key={o}
            onPress={() => onSelect(o)}
            style={[styles.chip, small && styles.chipSmall, isSelected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, small && styles.chipTextSmall, isSelected && styles.chipTextSelected]}>
              {label(o)} {count(o)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  importCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    // Steam / Xbox kartlarıyla aynı aralık.
    marginTop: 8,
    marginBottom: 12,
  },
  importInfo: { flex: 1, gap: 2 },
  importTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  importSub: { color: colors.textMuted, fontSize: 12 },
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bulkButton: {
    marginTop: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  bulkText: { color: colors.accent, fontSize: 13, fontWeight: "800" },
  heading: { color: colors.text, fontSize: 28, fontFamily: fonts.display, marginTop: 8 },
  header: { gap: 8, paddingBottom: 6 },
  spinner: { marginTop: 24 },
  message: { color: colors.textMuted, fontSize: 15, lineHeight: 22, marginTop: 24, textAlign: "center" },
  search: { marginTop: 10, paddingVertical: 11 },
  // ScrollView varsayılan olarak küçülebilir (flexShrink: 1); uzun listede çipler yarım kalmasın.
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  statusChip: { flexDirection: "row", alignItems: "center", gap: 5 },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
    gap: 4,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 6 },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  sheetText: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "600" },
  sheetTextOn: { color: colors.accent },
  sheetCount: { color: colors.textMuted, fontSize: 14 },
  chipSmall: { paddingHorizontal: 11, paddingVertical: 5 },
  chipSelected: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  chipTextSmall: { fontSize: 13 },
  chipTextSelected: { color: colors.text },
  list: { paddingBottom: 24 },
  sectionHeader: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 16, marginBottom: 12 },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  moreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  linksBlock: { marginTop: 6, marginBottom: 4 },
  linksHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  linksTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  linksIcons: { flexDirection: "row", gap: 6, marginRight: 4 },
  shelf: { marginTop: 18 },
  shelfHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  sectionHeaderInline: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  shelfRow: { gap: 12 },
  gridRow: { gap: GAP, marginBottom: 16 },
});
