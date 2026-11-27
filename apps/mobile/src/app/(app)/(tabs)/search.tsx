import {
  MEDIA_TYPES,
  MEDIA_TYPE_LABELS_TR,
  type MediaType,
  type PersonSummary,
  type SearchResult,
} from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { TextField } from "@/components/form";
import { MediaRow } from "@/components/media-row";
import { PeopleRow } from "@/components/people-row";
import { SearchSuggestions } from "@/components/search-suggestions";
import { SuggestionsList } from "@/components/suggestions-list";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";

type Filter = "all" | MediaType;
type Sort = "relevance" | "rating" | "newest";

const SORT_LABELS: Record<Sort, string> = { relevance: "En alakalı", rating: "Puan", newest: "En yeni" };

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
  if (sort === "rating") sorted.sort((a, b) => weightedRating(b) - weightedRating(a));
  else sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  return sorted;
}

/**
 * Sonuçları türlere ayırır. Bölüm sırası, bölümün en alakalı sonucunun sırasıdır
 * ("tarkan" → önce Müzik); eşitlikte MEDIA_TYPES sırası.
 */
function groupByType(results: SearchResult[], filter: Filter) {
  const firstIndex = (type: string) => {
    const i = results.findIndex((r) => r.type === type);
    return i === -1 ? Infinity : i;
  };
  return MEDIA_TYPES.filter((type) => filter === "all" || filter === type)
    .sort((a, b) => firstIndex(a) - firstIndex(b))
    .map((type) => ({
      type,
      title: MEDIA_TYPE_LABELS_TR[type],
      data: results.filter((r) => r.type === type),
    }))
    .filter((section) => section.data.length > 0);
}

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  // Öneri listesi yalnızca kutu odaktayken ve kullanıcı yazarken görünür.
  const [suggesting, setSuggesting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  // Makale konusu (Felsefe, Tarih, Bilgisayar Bilimleri…) — yalnızca "Makale" seçiliyken.
  const [subject, setSubject] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("relevance");
  const debounced = useDebounced(query.trim());
  // Sonuç, hangi aramaya ait olduğuyla birlikte tutulur; böylece "yükleniyor"
  // durumu ayrı bir state olmadan türetilir.
  const [response, setResponse] = useState<{
    query: string;
    results: SearchResult[];
    people: PersonSummary[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (debounced.length < 2) return;
    // Yeni arama başlarsa eski isteğin sonucu ekranı ezmesin.
    let cancelled = false;
    supabase.functions
      .invoke<{ results: SearchResult[]; people?: PersonSummary[] }>("search", { body: { query: debounced } })
      .then(({ data, error }) => {
        if (cancelled) return;
        setResponse(
          error || !data
            ? { query: debounced, results: [], people: [], error: "Arama yapılamadı, tekrar dene." }
            : { query: debounced, results: data.results, people: data.people ?? [], error: null },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const active = debounced.length >= 2;
  const current = active && response?.query === debounced ? response : null;
  const loading = active && current === null;
  const results = current?.results ?? [];
  const people = current?.people ?? [];
  const error = current?.error ?? null;

  // Yalnızca sonuçlarda gerçekten bulunan türler için çip göster.
  // (React Compiler açık olduğu için useMemo'ya gerek yok.)
  const availableTypes = MEDIA_TYPES.filter((type) => results.some((r) => r.type === type));
  // Seçili tür yeni aramada yoksa "Tümü"ne dön.
  const activeFilter: Filter = filter !== "all" && !availableTypes.includes(filter) ? "all" : filter;
  // Makalelerde ilk tür alanı konudur, müzikte Albüm / Single / EP / Şarkı (sunucu öyle doldurur).
  const subjects =
    activeFilter === "article" || activeFilter === "music"
      ? [...new Set(results.filter((r) => r.type === activeFilter && r.genres[0]).map((r) => r.genres[0]))]
      : [];
  const activeSubject = subject && subjects.includes(subject) ? subject : null;
  const filtered = activeSubject
    ? results.filter((r) => r.type !== activeFilter || r.genres[0] === activeSubject)
    : results;
  const sections = groupByType(sortResults(filtered, sort), activeFilter);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <Text style={styles.heading}>Ara</Text>
      <TextField
        placeholder="Film, dizi, oyun, kitap, müzik, podcast ara…"
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          setSuggesting(true);
        }}
        onFocus={() => setSuggesting(true)}
        onBlur={() => setSuggesting(false)}
        onSubmitEditing={() => setSuggesting(false)}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      <View style={styles.suggestAnchor}>
        <SearchSuggestions query={query} visible={suggesting} onPick={() => setSuggesting(false)} />
      </View>
      {loading ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
      {error ? <Text style={styles.message}>{error}</Text> : null}
      {current && !error && results.length === 0 ? (
        <Text style={styles.message}>Sonuç bulunamadı.</Text>
      ) : null}
      {availableTypes.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filters}
        >
          {(["all", ...availableTypes] as Filter[]).map((f) => {
            const selected = f === activeFilter;
            const count = f === "all" ? results.length : results.filter((r) => r.type === f).length;
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={[styles.filterChip, selected && styles.filterChipSelected]}
              >
                <Text style={[styles.filterText, selected && styles.filterTextSelected]}>
                  {f === "all" ? "Tümü" : MEDIA_TYPE_LABELS_TR[f]} {count}
                </Text>
              </Pressable>
            );
          })}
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
                style={[styles.subjectChip, selected && styles.filterChipSelected]}
              >
                <Text style={[styles.subjectText, selected && styles.filterTextSelected]}>
                  {sub ?? (activeFilter === "music" ? "Hepsi" : "Tüm konular")}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {results.length > 1 ? (
        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>Sırala:</Text>
          {(Object.keys(SORT_LABELS) as Sort[]).map((s) => (
            <Pressable key={s} onPress={() => setSort(s)} hitSlop={6}>
              <Text style={[styles.sortOption, s === sort && styles.sortOptionSelected]}>{SORT_LABELS[s]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <SectionList
        ListHeaderComponent={
          // Arama yokken boş ekran yerine kişiye özel öneriler.
          debounced.length < 2 ? (
            <SuggestionsList />
          ) : activeFilter === "all" ? (
            <PeopleRow people={people} />
          ) : undefined
        }
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader}>
            {section.title} <Text style={styles.sectionCount}>{section.data.length}</Text>
          </Text>
        )}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <MediaRow item={item} />
            </Pressable>
          </Link>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListFooterComponent={
          results.length > 0 ? (
            <Text style={styles.attribution}>
              Film ve dizi verileri TMDB&apos;den, anime verileri AniList&apos;ten, oyun verileri IGDB&apos;den,
              kitap verileri Open Library&apos;den, makale verileri OpenAlex&apos;ten, müzik verileri Deezer&apos;dan, podcast verileri Apple Podcasts&apos;ten alınmaktadır. Bu ürün TMDB API&apos;sini kullanır ancak TMDB tarafından onaylanmamıştır.
            </Text>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  // Önerilerin sonuçların üstünde açılması için sıfır yükseklikli çapa.
  suggestAnchor: { height: 0, zIndex: 10 },
  heading: { color: colors.text, fontSize: 28, fontWeight: "800", marginTop: 8, marginBottom: 16 },
  spinner: { marginTop: 24 },
  message: { color: colors.textMuted, fontSize: 15, marginTop: 24, textAlign: "center" },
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
  filterChipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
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
  sortRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 12 },
  sortLabel: { color: colors.textMuted, fontSize: 13 },
  sortOption: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortOptionSelected: { color: colors.accent, fontWeight: "800" },
  sectionHeader: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 20, marginBottom: 4 },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  separator: { height: 1, backgroundColor: colors.border },
  attribution: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 20, textAlign: "center" },
});
