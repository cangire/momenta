import Ionicons from "@expo/vector-icons/Ionicons";
import type { SearchResult } from "@momenta/shared";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { genreLabel } from "@/lib/genres";

export type YearRange = "all" | "2020" | "2010" | "2000" | "1990" | "older";

export interface SearchFilters {
  genres: string[];
  /** Kitap / makale yazarları. */
  authors: string[];
  years: YearRange;
  /** En düşük puan (10 üzerinden); 0 = hepsi. Filmde / dizide TMDB, oyunda IGDB, animede AniList puanı. */
  minRating: number;
}

export const NO_FILTERS: SearchFilters = { genres: [], authors: [], years: "all", minRating: 0 };

const yearLabel = (): Record<YearRange, string> => ({
  all: t("searchFilters.year.all"),
  "2020": t("searchFilters.year.2020"),
  "2010": t("searchFilters.year.2010"),
  "2000": t("searchFilters.year.2000"),
  "1990": t("searchFilters.year.1990"),
  older: t("searchFilters.year.older"),
});
// Sıra açıkça: "2020" gibi sayısal anahtarlar nesnede kendiliğinden öne sıralanıyor.
const YEAR_ORDER: YearRange[] = ["all", "2020", "2010", "2000", "1990", "older"];
const RATINGS = [0, 6, 7, 8];

export const activeFilterCount = (f: SearchFilters) =>
  (f.genres.length ? 1 : 0) + (f.authors.length ? 1 : 0) + (f.years !== "all" ? 1 : 0) + (f.minRating ? 1 : 0);

function yearOk(year: number | null, range: YearRange) {
  if (range === "all") return true;
  if (year == null) return false;
  if (range === "2020") return year >= 2020;
  if (range === "older") return year < 1990;
  const start = Number(range);
  return year >= start && year < start + 10;
}

// Puan filtresinde az oylu puanlar sayılmaz (1 oyla 10,0 alan kitap "8+"ya girmesin).
function ratingOk(r: SearchResult, min: number) {
  return !min || ((r.voteAverage ?? 0) >= min && (r.voteCount == null || r.voteCount === 0 || r.voteCount >= 10));
}

export function applyFilters(results: SearchResult[], f: SearchFilters): SearchResult[] {
  return results.filter(
    (r) =>
      (f.genres.length === 0 || r.genres.some((g) => f.genres.includes(g))) &&
      (f.authors.length === 0 || (r.authors ?? []).some((a) => f.authors.includes(a))) &&
      yearOk(r.year, f.years) &&
      ratingOk(r, f.minRating),
  );
}

/** Yıl ve puan seçenekleri: yalnızca sonuçlarda karşılığı olanlar (müzikte puan, podcastte yıl verisi yok; boş
 *  sonuç veren seçenek gösterilmez). İlk öğe her zaman "hepsi". */
export interface FilterOptions {
  years: YearRange[];
  ratings: number[];
}

export function filterOptions(results: SearchResult[]): FilterOptions {
  return {
    years: YEAR_ORDER.filter((y) => y === "all" || results.some((r) => yearOk(r.year, y))),
    ratings: RATINGS.filter((n) => n === 0 || results.some((r) => ratingOk(r, n))),
  };
}

/** Seçili türde karşılığı olmayan yıl / puan seçimi yok sayılır (örn. filmde 8+ seçip müziğe geçince). Seçim
 *  saklanır; karşılığı olan türe dönünce yeniden uygulanır. */
export function effectiveFilters(f: SearchFilters, o: FilterOptions): SearchFilters {
  const years = o.years.includes(f.years) ? f.years : "all";
  const minRating = o.ratings.includes(f.minRating) ? f.minRating : 0;
  return years === f.years && minRating === f.minRating ? f : { ...f, years, minRating };
}

/** Filtre ekranında gösterilecek en az bir bölüm var mı. */
export const hasFilterOptions = (genres: string[], authors: string[], o: FilterOptions) =>
  genres.length > 0 || authors.length > 0 || o.years.length > 1 || o.ratings.length > 1;

// Tür değil, biçim bildiren etiketler (müzikte Albüm / Şarkı, makalede Makale…): seçeneklerde gösterme.
const NOT_GENRES = new Set(["Albüm", "Şarkı", "Single", "EP", "Makale", "Kitap", "Podcast", "TV Filmi"]);

/** Sonuçlarda en çok geçen türler (filtre seçenekleri). */
export function topGenres(results: SearchResult[], limit = 16): string[] {
  const count = new Map<string, number>();
  for (const r of results) for (const g of r.genres) if (!NOT_GENRES.has(g)) count.set(g, (count.get(g) ?? 0) + 1);
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([g]) => g);
}

/** Kitap ve makale sonuçlarında en çok geçen yazarlar. */
export function topAuthors(results: SearchResult[], limit = 12): string[] {
  const count = new Map<string, number>();
  for (const r of results) for (const a of r.authors ?? []) if (a) count.set(a, (count.get(a) ?? 0) + 1);
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([a]) => a);
}

/** Arama filtreleri: tür (genre), yazar, yıl aralığı, en düşük puan. Seçimler hemen uygulanır. */
export function SearchFilterSheet({
  visible,
  genres,
  authors = [],
  options,
  value,
  onChange,
  onClose,
  resultCount,
}: {
  visible: boolean;
  genres: string[];
  authors?: string[];
  options: FilterOptions;
  value: SearchFilters;
  onChange: (f: SearchFilters) => void;
  onClose: () => void;
  resultCount: number;
}) {
  const toggleAuthor = (a: string) =>
    onChange({
      ...value,
      authors: value.authors.includes(a) ? value.authors.filter((x) => x !== a) : [...value.authors, a],
    });
  const toggleGenre = (g: string) =>
    onChange({
      ...value,
      genres: value.genres.includes(g) ? value.genres.filter((x) => x !== g) : [...value.genres, g],
    });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Pressable onPress={() => onChange(NO_FILTERS)} hitSlop={8}>
            <Text style={styles.clear}>{t("searchFilters.clear")}</Text>
          </Pressable>
          <Text style={styles.title}>{t("search.filter")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
          {genres.length > 0 ? (
            <>
              <Text style={styles.section}>{t("searchFilters.genre")}</Text>
              <View style={styles.wrap}>
                {genres.map((g) => (
                  <Chip key={g} label={genreLabel(g)} on={value.genres.includes(g)} onPress={() => toggleGenre(g)} />
                ))}
              </View>
            </>
          ) : null}
          {authors.length > 0 ? (
            <>
              <Text style={styles.section}>{t("searchFilters.author")}</Text>
              <View style={styles.wrap}>
                {authors.map((a) => (
                  <Chip key={a} label={a} on={value.authors.includes(a)} onPress={() => toggleAuthor(a)} />
                ))}
              </View>
            </>
          ) : null}
          {options.years.length > 1 ? (
            <>
              <Text style={styles.section}>{t("searchFilters.releaseYear")}</Text>
              <View style={styles.wrap}>
                {options.years.map((y) => (
                  <Chip
                    key={y}
                    label={yearLabel()[y]}
                    on={value.years === y}
                    onPress={() => onChange({ ...value, years: y })}
                  />
                ))}
              </View>
            </>
          ) : null}
          {options.ratings.length > 1 ? (
            <>
              <Text style={styles.section}>{t("searchFilters.rating")}</Text>
              <Text style={styles.hint}>{t("searchFilters.ratingHint")}</Text>
              <View style={styles.wrap}>
                {options.ratings.map((r) => (
                  <Chip
                    key={r}
                    label={r === 0 ? t("searchFilters.everything") : `${r}+ ★`}
                    on={value.minRating === r}
                    onPress={() => onChange({ ...value, minRating: r })}
                  />
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>
        <Pressable onPress={onClose} style={styles.apply}>
          <Text style={styles.applyText}>{t("searchFilters.showResults", { count: resultCount })}</Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable testID={`filter-chip-${label}`} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  clear: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  content: { padding: 16, gap: 10, paddingBottom: 30 },
  section: { color: colors.text, fontSize: 16, fontWeight: "800", marginTop: 8 },
  hint: { color: colors.textMuted, fontSize: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textSoft, fontSize: 14, fontWeight: "600" },
  chipTextOn: { color: colors.text },
  apply: {
    margin: 16,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
    backgroundColor: colors.accentFill,
  },
  applyText: { color: colors.text, fontSize: 16, fontWeight: "800" },
});
