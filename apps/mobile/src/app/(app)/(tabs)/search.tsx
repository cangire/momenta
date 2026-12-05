import Ionicons from "@expo/vector-icons/Ionicons";
import { listPerf } from "@/lib/list-perf";
import {
  MEDIA_TYPES,
  isReadType,
  type LibraryStatus,
  type MediaType,
  type ReadFormat,
  type PersonSummary,
  type SearchResult,
} from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useMediaMenu } from "@/components/media-menu";
import { tap } from "@/lib/haptics";
import { saveLibraryEntries } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";
import { TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { PeopleRow, PersonAvatar } from "@/components/people-row";
import {
  activeFilterCount,
  applyFilters,
  NO_FILTERS,
  SearchFilterSheet,
  topAuthors,
  topGenres,
  type SearchFilters,
} from "@/components/search-filters";
import { SearchSuggestions } from "@/components/search-suggestions";
import { SuggestionsList } from "@/components/suggestions-list";
import { colors } from "@/constants/colors";
import { useHiddenTypes } from "@/lib/content-types";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";
import { mediaTypeLabels, readFormatLabel } from "@/lib/labels";
import { dateLocale, t } from "@/lib/i18n";
import { genreLabel } from "@/lib/genres";

type PeopleKind = "people" | "authors" | "companies";
type Filter = "all" | MediaType | PeopleKind;

// Kişi sonuçları üç ayrı çip: oyuncu / yönetmen / sanatçı, yazar / akademisyen, yapım şirketi / oyun stüdyosu.
const isAuthor = (p: PersonSummary) =>
  p.role === "Yazar" || p.role === "Akademisyen";
const isCompany = (p: PersonSummary) =>
  p.role === "Yapım şirketi" || p.role === "Stüdyo";
const peopleGroupDefs = (): {
  key: PeopleKind;
  label: string;
  match: (p: PersonSummary) => boolean;
}[] => [
  {
    key: "people",
    label: t("search.people"),
    match: (p) => !isAuthor(p) && !isCompany(p),
  },
  { key: "authors", label: t("search.authors"), match: isAuthor },
  { key: "companies", label: t("search.companies"), match: isCompany },
];
const isPeopleKind = (f: Filter): f is PeopleKind =>
  peopleGroupDefs().some((g) => g.key === f);
type Sort = "relevance" | "rating" | "newest";

const sortLabels = (): Record<Sort, string> => ({
  relevance: t("search.sort.relevance"),
  rating: t("search.sort.rating"),
  newest: t("search.sort.newest"),
});

/**
 * Ağırlıklı puan (IMDb Top 250'nin kullandığı Bayes formülü): az oy almış 10/10'lar
 * yüzlerce oy almış 8.5'lerin önüne geçmesin.
 */
function weightedRating(r: SearchResult): number {
  const v = r.voteCount ?? 0;
  const R = r.voteAverage ?? 0;
  const m = 300; // güvenilir sayılması için gereken oy
  const C = 6.5; // ortalama puan
  return (v / (v + m)) * R + (m / (v + m)) * C;
}

function sortResults(results: SearchResult[], sort: Sort): SearchResult[] {
  if (sort === "relevance") return results; // sunucu zaten alakaya göre sıralı döner
  const sorted = [...results];
  if (sort === "rating")
    sorted.sort((a, b) => weightedRating(b) - weightedRating(a));
  else sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  return sorted;
}

/**
 * Sonuçları türlere ayırır. Bölüm sırası, bölümün en alakalı sonucunun sırasıdır
 * ("tarkan" → önce Müzik); eşitlikte MEDIA_TYPES sırası.
 */
// Yan türler (podcast, makale, müzik): adı birebir tutmadıkça film / dizi / oyunun önüne geçmesin
// ("nolan" → önce podcastler değil, Nolan'ın filmleri).
const SIDE_TYPES = new Set<MediaType>([
  "podcast",
  "article",
  "music",
  "audiobook",
  "comic",
]);

function groupByType(
  results: SearchResult[],
  filter: Filter,
  query = "",
  personMatch = false,
) {
  const q = query.trim().toLocaleLowerCase(dateLocale());
  const firstIndex = (type: MediaType) => {
    const i = results.findIndex((r) => r.type === type);
    if (i === -1) return Infinity;
    const exact = results.some(
      (r) => r.type === type && r.title.toLocaleLowerCase(dateLocale()) === q,
    );
    // Aranan bir kişiyse (yönetmen, yazar…) yan türler her durumda sonda.
    return SIDE_TYPES.has(type) && (!exact || personMatch) ? i + 1000 : i;
  };
  return MEDIA_TYPES.filter((type) => filter === "all" || filter === type)
    .sort((a, b) => firstIndex(a) - firstIndex(b))
    .map((type) => ({
      type,
      title: mediaTypeLabels()[type],
      data: results.filter((r) => r.type === type),
    }))
    .filter((section) => section.data.length > 0);
}

export default function SearchScreen() {
  const media = useMediaMenu();
  const { session } = useAuth();
  const userId = session?.user.id;
  // Çoklu seçim: null = kapalı. Seçilenlere alttaki çubuktan tek seferde durum verilir (her tür için ortak adlar).
  const [picked, setPicked] = useState<Map<string, SearchResult> | null>(null);
  const [savingPick, setSavingPick] = useState(false);

  function togglePick(item: SearchResult) {
    tap();
    setPicked((cur) => {
      const next = new Map(cur ?? []);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  }

  async function applyPick(status: LibraryStatus) {
    if (!userId || !picked || picked.size === 0) return;
    setSavingPick(true);
    try {
      await saveLibraryEntries(userId, [...picked.keys()], { status });
      tap();
      Alert.alert(t("search.pick.saved", { count: picked.size }));
      setPicked(null);
    } catch {
      Alert.alert(t("search.pick.failed"));
    } finally {
      setSavingPick(false);
    }
  }
  const [query, setQuery] = useState("");
  // Öneri listesi yalnızca kutu odaktayken ve kullanıcı yazarken görünür.
  const [suggesting, setSuggesting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  // Makale konusu (Felsefe, Tarih, Bilgisayar Bilimleri…) — yalnızca "Makale" seçiliyken.
  const [subject, setSubject] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("relevance");
  // Tür / yıl / puan filtreleri (Filtrele paneli).
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debounced = useDebounced(query.trim());
  // YouTube'un tam araması kotalı: yalnızca kullanıcı "YouTube'da ara" deyince, o sorgu için.
  const [youtubeFor, setYoutubeFor] = useState<string | null>(null);
  const youtube = youtubeFor === debounced;
  // Sonuç, hangi aramaya ait olduğuyla birlikte tutulur; böylece "yükleniyor"
  // durumu ayrı bir state olmadan türetilir.
  const [response, setResponse] = useState<{
    query: string;
    youtube: boolean;
    results: SearchResult[];
    people: PersonSummary[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (debounced.length < 2) return;
    // Yeni arama başlarsa eski isteğin sonucu ekranı ezmesin.
    let cancelled = false;
    supabase.functions
      .invoke<{ results: SearchResult[]; people?: PersonSummary[] }>("search", {
        body: { query: debounced, youtube },
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        setResponse(
          error || !data
            ? {
                query: debounced,
                youtube,
                results: [],
                people: [],
                error: t("search.failed"),
              }
            : {
                query: debounced,
                youtube,
                results: data.results,
                people: data.people ?? [],
                error: null,
              },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, youtube]);

  const active = debounced.length >= 2;
  // YouTube araması yüklenirken eski sonuçlar ekranda kalır (liste boşalmasın).
  const current = active && response?.query === debounced ? response : null;
  const youtubeLoading =
    youtube && response?.query === debounced && !response.youtube;
  const loading = active && current === null;
  const hidden = useHiddenTypes();
  // Kapatılan türler (Ayarlar → İlgilendiğim türler) aramada da gelmez.
  const results = (current?.results ?? []).filter((r) => !hidden.has(r.type));
  const people = current?.people ?? [];
  const error = current?.error ?? null;

  // Yalnızca sonuçlarda gerçekten bulunan türler için çip göster.
  // (React Compiler açık olduğu için useMemo'ya gerek yok.)
  const availableTypes = MEDIA_TYPES.filter((type) =>
    results.some((r) => r.type === type),
  );
  // Seçili tür yeni aramada yoksa "Tümü"ne dön.
  const peopleGroups = peopleGroupDefs()
    .map((g) => ({ ...g, list: people.filter(g.match) }))
    .filter((g) => g.list.length > 0);
  const activeFilter: Filter = isPeopleKind(filter)
    ? peopleGroups.some((g) => g.key === filter)
      ? filter
      : "all"
    : filter !== "all" && !availableTypes.includes(filter)
      ? "all"
      : filter;
  const peopleActive = isPeopleKind(activeFilter);
  // Makalelerde ilk tür alanı konudur, müzikte Albüm / Single / EP / Şarkı (sunucu öyle doldurur);
  // mangada alt etiket: Manga / Manhwa / Manhua / One-shot.
  const subjectOf = (r: SearchResult) =>
    (activeFilter === "manga" ? r.readFormat : r.genres[0]) ?? null;
  const subjects =
    activeFilter === "article" ||
    activeFilter === "music" ||
    activeFilter === "manga"
      ? [
          ...new Set(
            results
              .filter((r) => r.type === activeFilter && subjectOf(r))
              .map((r) => subjectOf(r) as string),
          ),
        ]
      : [];
  const activeSubject = subject && subjects.includes(subject) ? subject : null;
  const filtered = activeSubject
    ? results.filter(
        (r) => r.type !== activeFilter || subjectOf(r) === activeSubject,
      )
    : results;
  // Filtre seçenekleri, seçili türdeki sonuçlardan (Kişiler'de filtre yok).
  const inType =
    activeFilter === "all" || peopleActive
      ? // Tümü'nde tür seçenekleri ana türlerden (podcast / müzik / makale etiketleri kalabalık etmesin).
        filtered.filter((r) => !SIDE_TYPES.has(r.type))
      : filtered.filter((r) => r.type === activeFilter);
  const genreOptions = topGenres(inType);
  const narrowed = applyFilters(filtered, filters);
  const sections = peopleActive
    ? []
    : groupByType(
        sortResults(narrowed, sort),
        activeFilter,
        debounced,
        people.some((p) =>
          p.name
            .toLocaleLowerCase(dateLocale())
            .includes(debounced.toLocaleLowerCase(dateLocale())),
        ),
      );
  const shownCount =
    activeFilter === "all"
      ? narrowed.length
      : narrowed.filter((r) => r.type === activeFilter).length;
  const filterCount = activeFilterCount(filters);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <Text style={styles.heading}>{t("search.heading")}</Text>
      <TextField
        placeholder={t("search.placeholder")}
        value={query}
        onChangeText={(text) => {
          setQuery(text);
          setSuggesting(true);
        }}
        onFocus={() => setSuggesting(true)}
        onBlur={() => setSuggesting(false)}
        onSubmitEditing={() => setSuggesting(false)}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      <View style={styles.suggestAnchor}>
        <SearchSuggestions
          query={query}
          visible={suggesting}
          onPick={() => setSuggesting(false)}
        />
      </View>
      {loading ? (
        <ActivityIndicator color={colors.accent} style={styles.spinner} />
      ) : null}
      {error ? <Text style={styles.message}>{error}</Text> : null}
      {current && !error && results.length === 0 ? (
        <Text style={styles.message}>{t("search.noResults")}</Text>
      ) : null}
      {results.length > 0 || people.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filters}
        >
          {!peopleActive && results.length > 1 ? (
            <Pressable
              onPress={() => setFiltersOpen(true)}
              style={[
                styles.filterChip,
                styles.filterButton,
                filterCount > 0 && styles.filterChipSelected,
              ]}
            >
              <Ionicons name="options-outline" size={15} color={colors.text} />
              <Text
                style={[
                  styles.filterText,
                  filterCount > 0 && styles.filterTextSelected,
                ]}
              >
                {t("search.filter")}
                {filterCount ? ` · ${filterCount}` : ""}
              </Text>
            </Pressable>
          ) : null}
          {
            // Kişi grupları Tümü'nün hemen yanında (satırın sonunda gözden kaçıyordu).
            (
              [
                "all",
                ...peopleGroups.map((g) => g.key),
                ...availableTypes,
              ] as Filter[]
            ).map((f) => {
              const selected = f === activeFilter;
              const group = peopleGroups.find((g) => g.key === f);
              const count =
                f === "all"
                  ? results.length
                  : group
                    ? group.list.length
                    : results.filter((r) => r.type === f).length;
              return (
                <Pressable
                  key={f}
                  onPress={() => setFilter(f)}
                  style={[
                    styles.filterChip,
                    selected && styles.filterChipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      selected && styles.filterTextSelected,
                    ]}
                  >
                    {f === "all"
                      ? t("search.all")
                      : group
                        ? group.label
                        : mediaTypeLabels()[f as MediaType]}{" "}
                    {count}
                  </Text>
                </Pressable>
              );
            })
          }
        </ScrollView>
      ) : null}
      {subjects.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filters}
        >
          {[null, ...subjects].map((sub) => {
            const selected = sub === activeSubject;
            return (
              <Pressable
                key={sub ?? "all"}
                onPress={() => setSubject(sub)}
                style={[
                  styles.subjectChip,
                  selected && styles.filterChipSelected,
                ]}
              >
                <Text
                  style={[
                    styles.subjectText,
                    selected && styles.filterTextSelected,
                  ]}
                >
                  {sub
                    ? activeFilter === "manga"
                      ? readFormatLabel(sub as ReadFormat)
                      : genreLabel(sub)
                    : activeFilter === "music" || activeFilter === "manga"
                      ? t("search.everything")
                      : t("search.allSubjects")}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {results.length > 1 && !peopleActive ? (
        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>{t("search.sortBy")}</Text>
          {(Object.keys(sortLabels()) as Sort[]).map((s) => (
            <Pressable key={s} onPress={() => setSort(s)} hitSlop={6}>
              <Text
                style={[
                  styles.sortOption,
                  s === sort && styles.sortOptionSelected,
                ]}
              >
                {sortLabels()[s]}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <SectionList
        {...listPerf}
        ListHeaderComponent={
          // Arama yokken boş ekran yerine kişiye özel öneriler.
          debounced.length < 2 ? (
            <>
              <Link href="/discover" asChild>
                <Pressable
                  style={({ pressed }) => [
                    styles.discoverButton,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={18}
                    color={colors.accent}
                  />
                  <View style={styles.flex}>
                    <Text style={styles.discoverTitle}>
                      {t("discover.entry")}
                    </Text>
                    <Text style={styles.discoverHint}>
                      {t("discover.entryHint")}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={colors.textMuted}
                  />
                </Pressable>
              </Link>
              <SuggestionsList />
            </>
          ) : peopleActive ? (
            <PeopleList
              people={
                peopleGroups.find((g) => g.key === activeFilter)?.list ?? []
              }
            />
          ) : activeFilter === "all" && filterCount === 0 ? (
            <PeopleRow people={people} />
          ) : filterCount > 0 && shownCount === 0 ? (
            <Text style={styles.message}>{t("search.noFilterResults")}</Text>
          ) : undefined
        }
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader}>
            {section.title}{" "}
            <Text style={styles.sectionCount}>{section.data.length}</Text>
          </Text>
        )}
        renderItem={({ item }) =>
          picked ? (
            <Pressable
              onPress={() => togglePick(item)}
              style={({ pressed }) => [styles.pickRow, pressed && { opacity: 0.6 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: picked.has(item.id) }}
            >
              <Ionicons
                name={picked.has(item.id) ? "checkmark-circle" : "ellipse-outline"}
                size={24}
                color={picked.has(item.id) ? colors.accent : colors.textMuted}
              />
              <View style={styles.pickFlex}>
                <MediaRow item={item} />
              </View>
            </Pressable>
          ) : (
            <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
              <Pressable
                style={({ pressed }) => pressed && { opacity: 0.6 }}
                onLongPress={() =>
                  media.open({ id: item.id, type: item.type, title: item.title, ytKind: item.ytKind }, [
                    {
                      label: t("search.pick.select"),
                      icon: "checkbox-outline",
                      onPress: () => setPicked(new Map([[item.id, item]])),
                    },
                  ])
                }
                delayLongPress={350}
              >
                <MediaRow item={item} />
              </Pressable>
            </Link>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListFooterComponent={
          current && !peopleActive ? (
            <>
              {!current.youtube ? (
                <Pressable
                  onPress={() => setYoutubeFor(debounced)}
                  disabled={youtubeLoading}
                  style={({ pressed }) => [
                    styles.youtubeButton,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  {youtubeLoading ? (
                    <ActivityIndicator size="small" color={colors.textMuted} />
                  ) : (
                    <Ionicons name="logo-youtube" size={16} color="#EF4444" />
                  )}
                  <Text style={styles.youtubeText}>
                    {t("search.searchYoutube")}
                  </Text>
                </Pressable>
              ) : null}
              {results.length > 0 ? (
                <Text style={styles.attribution}>
                  {t("search.attribution")}
                </Text>
              ) : null}
            </>
          ) : undefined
        }
      />
      <SearchFilterSheet
        visible={filtersOpen}
        genres={genreOptions}
        authors={topAuthors(
          activeFilter === "all" || peopleActive
            ? filtered.filter((r) => isReadType(r.type))
            : inType,
        )}
        value={filters}
        onChange={setFilters}
        onClose={() => setFiltersOpen(false)}
        resultCount={shownCount}
      />
      {picked ? (
        <View style={styles.pickBar}>
          <View style={styles.pickHead}>
            <Text style={styles.pickCount}>
              {picked.size > 0 ? t("bulkAdd.selectedCount", { count: picked.size }) : t("search.pick.hint")}
            </Text>
            <Pressable onPress={() => setPicked(null)} hitSlop={8}>
              <Text style={styles.pickCancel}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
          <View style={styles.pickActions}>
            {(["planned", "in_progress", "completed"] as const).map((s) => (
              <Pressable
                key={s}
                onPress={() => applyPick(s)}
                disabled={picked.size === 0 || savingPick}
                style={({ pressed }) => [
                  styles.pickButton,
                  (picked.size === 0 || savingPick) && { opacity: 0.4 },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.pickButtonText}>{t(`search.pick.${s}`)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {media.menu}
    </SafeAreaView>
  );
}

/** Kişiler (yönetmen, oyuncu, yazar, sanatçı…): dikey liste. */
function PeopleList({ people }: { people: PersonSummary[] }) {
  return (
    <View style={styles.people}>
      {people.map((p) => (
        <Link
          key={p.id}
          href={{ pathname: "/person/[id]", params: { id: p.id } }}
          asChild
        >
          <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <View style={styles.personRow}>
              <PersonAvatar name={p.name} photoUrl={p.photoUrl} size={52} />
              <View style={styles.flex}>
                <Text style={styles.personName} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={styles.personRole}>{p.role}</Text>
                {p.knownFor ? (
                  <Text style={styles.personKnown} numberOfLines={1}>
                    {p.knownFor}
                  </Text>
                ) : null}
              </View>
            </View>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pickRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  pickFlex: { flex: 1 },
  pickBar: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  pickHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pickCount: { color: colors.text, fontSize: 14, fontWeight: "700", flex: 1 },
  pickCancel: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  pickActions: { flexDirection: "row", gap: 8 },
  pickButton: {
    flex: 1,
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  pickButtonText: { color: colors.text, fontSize: 14, fontWeight: "800" },
  discoverButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  discoverTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  discoverHint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  filterButton: { flexDirection: "row", alignItems: "center", gap: 5 },
  people: { gap: 14, paddingVertical: 8 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  personName: { color: colors.text, fontSize: 16, fontWeight: "700" },
  personRole: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 1,
  },
  personKnown: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  // Önerilerin sonuçların üstünde açılması için sıfır yükseklikli çapa.
  suggestAnchor: { height: 0, zIndex: 10 },
  heading: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "800",
    marginTop: 8,
    marginBottom: 16,
  },
  spinner: { marginTop: 24 },
  message: {
    color: colors.textMuted,
    fontSize: 15,
    marginTop: 24,
    textAlign: "center",
  },
  list: { paddingBottom: 24 },
  // ScrollView varsayılan olarak küçülebilir (flexShrink: 1); uzun listede çipler yarım kalmasın.
  filterScroll: { flexGrow: 0, flexShrink: 0, marginTop: 12 },
  filters: { gap: 8 },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  filterTextSelected: { color: colors.text },
  subjectChip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  subjectText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 12,
  },
  sortLabel: { color: colors.textMuted, fontSize: 13 },
  sortOption: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortOptionSelected: { color: colors.accent, fontWeight: "800" },
  sectionHeader: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 20,
    marginBottom: 4,
  },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  separator: { height: 1, backgroundColor: colors.border },
  youtubeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  youtubeText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  attribution: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 20,
    textAlign: "center",
  },
});
