import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { useMediaMenu } from "@/components/media-menu";
import { MediaRow } from "@/components/media-row";
import { PickButton } from "@/components/pick-mode";
import { FilterChoice } from "@/components/filter-choice";
import { TYPE_ICONS } from "@/components/type-picker";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { getSuggestions, type Suggestion } from "@/lib/suggestions";
import { useHiddenTypes } from "@/lib/content-types";
import {
  activeFilterCount,
  applyFilters,
  effectiveFilters,
  filterOptions,
  NO_FILTERS,
  SearchFilterSheet,
  topGenres,
  type SearchFilters,
} from "@/components/search-filters";
import { sortOptions } from "@/components/search/helpers";
import { mediaTypeLabels } from "@/lib/labels";
import { useNotSuggested } from "@/lib/not-suggested";

/**
 * "Bunlar ilgini çekebilir": sevdiklerine benzeyenler ve arkadaşlarının sevdikleri.
 * `onToggle` verilirse (Toplu ekle) satırlar seçilebilir; yoksa detay sayfasına gider.
 */
export function SuggestionsList({
  selected,
  onToggle,
  exclude,
  onStart,
}: {
  selected?: Set<string>;
  onToggle?: (item: Suggestion) => void;
  exclude?: Set<string>;
  /** Toplu seçimi başlatır (düğme ya da satıra basılı tutma); verilmezse düğme yok. */
  onStart?: (item?: Suggestion) => void;
}) {
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [type, setType] = useState<MediaType | "all">("all");
  // Sıralama: önerilen (uygunluk), en yeni (yıl), puan.
  const [sort, setSort] = useState<"fit" | "newest" | "rating">("fit");
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getSuggestions()
      .then((r) => !cancelled && setItems(r))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, []);

  async function refresh() {
    setRefreshing(true);
    setError(false);
    try {
      setItems(await getSuggestions(true));
    } catch {
      setError(true);
    } finally {
      setRefreshing(false);
    }
  }

  // Kapatılan türler ekranda süzülür: ayar değişince liste yeniden yüklenmeden güncellenir.
  const hidden = useHiddenTypes();
  const unwanted = useNotSuggested();
  const media = useMediaMenu(undefined, { suggested: true });
  const visible = (items ?? []).filter((i) => !exclude?.has(i.id) && !unwanted.has(i.id) && !hidden.has(i.type));
  const types = [...new Set(visible.map((i) => i.type))];
  const activeType = type !== "all" && !types.includes(type) ? "all" : type;
  const byType = visible.filter((i) => activeType === "all" || i.type === activeType);
  // Yıl / puan seçenekleri yalnızca verisi olanlardan (bkz. filterOptions).
  const options = filterOptions(byType);
  const active = effectiveFilters(filters, options);
  const filteredByType = applyFilters(byType, active) as typeof byType;
  // Puanı / yılı olmayan türde o sıralama gösterilmez (bkz. sortOptions).
  const sorts = sortOptions(byType);
  const appliedSort = sort === "fit" || sorts.includes(sort) ? sort : "fit";
  const filterCount = activeFilterCount(active);
  const shown =
    appliedSort === "fit"
      ? filteredByType
      : [...filteredByType].sort((a, b) =>
          appliedSort === "newest"
            ? (b.year ?? 0) - (a.year ?? 0)
            : (b.voteAverage ?? 0) - (a.voteAverage ?? 0) || (b.year ?? 0) - (a.year ?? 0),
        );

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <Ionicons name="sparkles" size={18} color={colors.accent} />
        <Text style={styles.title}>{t("suggestions.title")}</Text>
        <Pressable onPress={refresh} disabled={refreshing} hitSlop={8} accessibilityLabel={t("suggestions.refresh")}>
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Ionicons name="refresh" size={18} color={colors.textMuted} />
          )}
        </Pressable>
      </View>
      <Text style={styles.sub}>{t("suggestions.sub")}</Text>

      {visible.length > 1 ? (
        <View style={styles.filters}>
          <FilterChoice<MediaType | "all">
            title={t("filterChoice.type")}
            value={activeType}
            onChange={setType}
            options={(types.length > 1 ? (["all", ...types] as (MediaType | "all")[]) : []).map((ty) => ({
              key: ty,
              label: ty === "all" ? t("suggestions.all") : mediaTypeLabels()[ty],
              icon: ty === "all" ? "apps-outline" : TYPE_ICONS[ty],
            }))}
            leading={
              <Pressable
                onPress={() => setFiltersOpen(true)}
                style={[styles.chip, styles.filterChip, filterCount > 0 && styles.chipOn]}
              >
                <Ionicons name="options-outline" size={14} color={colors.text} />
                <Text style={[styles.chipText, filterCount > 0 && styles.chipTextOn]}>
                  {t("suggestions.filter")}
                  {filterCount ? ` · ${filterCount}` : ""}
                </Text>
              </Pressable>
            }
          />
        </View>
      ) : null}

      {visible.length > 1 ? (
        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>{t("suggestions.sort")}</Text>
          {(
            [
              ["fit", t("suggestions.sortFit")],
              ["newest", t("suggestions.sortNewest")],
              ["rating", t("suggestions.sortRating")],
            ] as const
          )
            .filter(([k]) => k === "fit" || sorts.includes(k))
            .map(([k, label]) => (
              <Pressable key={k} onPress={() => setSort(k)} hitSlop={6}>
                <Text style={[styles.sortOption, appliedSort === k && styles.sortOn]}>{label}</Text>
              </Pressable>
            ))}
        </View>
      ) : null}

      {onStart && !onToggle && shown.length > 1 ? <PickButton onPress={() => onStart()} /> : null}

      {items === null && !error ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
      {error ? <Text style={styles.sub}>{t("suggestions.error")}</Text> : null}
      {items !== null && shown.length === 0 && !error ? <Text style={styles.sub}>{t("suggestions.empty")}</Text> : null}

      {shown.map((item) => {
        const reason = (
          <View style={styles.reason}>
            <Ionicons name="sparkles-outline" size={12} color={colors.accent} />
            <Text style={styles.reasonText} numberOfLines={1}>
              {item.reason}
            </Text>
          </View>
        );
        if (onToggle) {
          const on = selected?.has(item.id) ?? false;
          return (
            <Pressable
              key={item.id}
              onPress={() => onToggle(item)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => pressed && { opacity: 0.6 }}
            >
              <View style={styles.row}>
                <View style={styles.flex}>
                  <MediaRow item={item} footer={reason} />
                </View>
                <Ionicons
                  name={on ? "checkmark-circle" : "ellipse-outline"}
                  size={26}
                  color={on ? colors.accent : colors.textMuted}
                />
              </View>
            </Pressable>
          );
        }
        return (
          <Link key={item.id} href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
            <Pressable
              style={({ pressed }) => pressed && { opacity: 0.6 }}
              onLongPress={() =>
                media.open(
                  { id: item.id, type: item.type, title: item.title, ytKind: item.ytKind },
                  onStart
                    ? [{ label: t("search.pick.select"), icon: "checkbox-outline", onPress: () => onStart(item) }]
                    : [],
                )
              }
              delayLongPress={350}
            >
              <MediaRow item={item} footer={reason} />
            </Pressable>
          </Link>
        );
      })}
      {media.menu}
      <SearchFilterSheet
        visible={filtersOpen}
        genres={topGenres(byType)}
        options={options}
        value={active}
        onChange={setFilters}
        onClose={() => setFiltersOpen(false)}
        resultCount={filteredByType.length}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 4, marginTop: 8 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 18, fontFamily: fonts.display },
  sub: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  spinner: { marginTop: 20 },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 6 },
  sortLabel: { color: colors.textMuted, fontSize: 13 },
  sortOption: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortOn: { color: colors.accent, fontWeight: "800" },
  filters: { marginVertical: 8 },
  filterChip: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  reason: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  reasonText: { flex: 1, color: colors.accent, fontSize: 12, fontWeight: "600" },
});
