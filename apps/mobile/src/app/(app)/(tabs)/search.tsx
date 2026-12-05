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
import { PeopleRow } from "@/components/people-row";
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
import {
  groupByType,
  isPeopleKind,
  peopleGroupDefs,
  SIDE_TYPES,
  sortLabels,
  sortResults,
  type Filter,
  type Sort,
} from "@/components/search/helpers";
import { PeopleList } from "@/components/search/people-list";
import { styles } from "@/components/search/styles";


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
