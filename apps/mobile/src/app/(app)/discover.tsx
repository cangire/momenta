import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType, SearchResult } from "@momenta/shared";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useMediaMenu } from "@/components/media-menu";
import { PickButton, PickRow, usePick } from "@/components/pick-mode";
import { TypePicker } from "@/components/type-picker";
import { MediaRow } from "@/components/media-row";
import type { YearRange } from "@/components/search-filters";
import { ScrollButton } from "@/components/scroll-button";
import { useScrollTop } from "@/lib/use-scroll-top";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { useHiddenTypes, visibleTypes } from "@/lib/content-types";
import {
  discoverCountries,
  isNamedLanguage,
  discover,
  discoverSupports,
  loadSavedProviders,
  loadSavedType,
  normalizeDiscover,
  saveProviders,
  saveType,
  type DiscoverSort,
  type WatchProviderOption,
} from "@/lib/discover";
import { genreLabel } from "@/lib/genres";
import { t } from "@/lib/i18n";
import { shortProvider } from "@/lib/labels";
import { useOpenTime } from "@/lib/open-time";
import { useNotSuggested } from "@/lib/not-suggested";

const YEARS: YearRange[] = ["all", "2020", "2010", "2000", "1990", "older"];
const RATINGS = [0, 6, 7, 8, 9];
const SORTS: DiscoverSort[] = ["popular", "rating", "newest"];
// Keşifte anlamlı olmayan türler (tek tek eklenen eserler, oyuncu kartları vb.).
const SKIP = new Set<string>(["boardgame"]);

type Key = string;

/**
 * Yazmadan keşif: bir tür seç, alt tür (fantastik, bilim kurgu…), yıl ve en düşük puanla süz.
 * Örn. "2020'den sonraki 8 üstü fantastik animeler". Film / dizi TMDB'den, anime / manga / novel AniList'ten,
 * oyun IGDB'den; diğer türler daha önce kataloğa girmiş içeriklerden.
 */
export default function DiscoverScreen() {
  const { list: scroll, toTop, far } = useScrollTop();
  const media = useMediaMenu(undefined, { suggested: true });
  const unwanted = useNotSuggested();
  const pick = usePick();
  const hidden = useHiddenTypes();
  const types = visibleTypes(hidden).filter((x) => !SKIP.has(x));
  const [type, setType] = useState<MediaType>(types.includes("movie") ? "movie" : types[0]);
  const [genres, setGenres] = useState<string[]>([]);
  const [years, setYears] = useState<YearRange>("all");
  const [minRating, setMinRating] = useState(0);
  const [sort, setSort] = useState<DiscoverSort>("popular");
  const [country, setCountry] = useState<string | null>(null);
  const [providers, setProviders] = useState<number[]>([]);
  const [language, setLanguage] = useState<string | null>(null);
  // Makalede sonucu olan diller: hangi tür + alt tür için geldiyse onunla.
  const [languageOptions, setLanguageOptions] = useState<{ key: Key; list: string[] } | null>(null);
  const [page, setPage] = useState(1);
  const [providerOptions, setProviderOptions] = useState<WatchProviderOption[]>([]);
  // Sonucu olan ülkeler: hangi tür + süzgeç için geldiyse onunla (ülke seçimi hariç).
  const [countryOptions, setCountryOptions] = useState<{ key: Key; list: string[] } | null>(null);

  // Bir kez: en son bakılan tür ve kayıtlı platformlar ("Netflix'im var" her keşifte seçili gelsin).
  const typesKey = types.join(",");
  useEffect(() => {
    let cancelled = false;
    loadSavedType(typesKey.split(",") as MediaType[]).then((saved) => {
      if (!cancelled && saved) setType(saved);
    });
    loadSavedProviders().then((ids) => {
      if (!cancelled && ids.length) setProviders(ids);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca açılışta
  }, []);
  // Sonuçlar hangi sorguya aitse onunla birlikte tutulur ("yükleniyor" ayrı state olmadan türetilir).
  const key: Key = JSON.stringify([type, genres, years, minRating, sort, country, providers, language]);
  const languageKey: Key = JSON.stringify([type, genres]);
  const countryKey: Key = JSON.stringify([type, genres, years, minRating, providers]);
  const [data, setData] = useState<{
    key: Key;
    page: number;
    results: SearchResult[];
    genreOptions: string[];
    hasMore: boolean;
    error: boolean;
  } | null>(null);
  const [options, setOptions] = useState<{
    type: MediaType;
    list: string[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    discover({ type, genres, years, minRating, sort, page, country, providers, language })
      .then((r) => {
        if (cancelled) return;
        setOptions({ type, list: r.genreOptions });
        if (r.providerOptions.length) setProviderOptions(r.providerOptions);
        if (r.countryOptions !== undefined)
          setCountryOptions(r.countryOptions ? { key: countryKey, list: r.countryOptions } : null);
        if (r.languageOptions !== undefined)
          setLanguageOptions(r.languageOptions ? { key: languageKey, list: r.languageOptions } : null);
        setData((prev) => ({
          key,
          page,
          results: page > 1 && prev?.key === key ? [...prev.results, ...r.results] : r.results,
          genreOptions: r.genreOptions,
          hasMore: r.hasMore,
          error: false,
        }));
      })
      .catch(() => {
        if (!cancelled)
          setData({
            key,
            page,
            results: [],
            genreOptions: [],
            hasMore: false,
            error: true,
          });
      });
    return () => {
      cancelled = true;
    };
  }, [key, countryKey, languageKey, page, type, genres, years, minRating, sort, country, providers, language]);

  const current = data?.key === key ? data : null;
  useOpenTime("discover", !!current && !current.error);
  const loadingFirst = current === null || (current.page < page && page === 1);
  const loadingMore = current !== null && current.page < page;
  const genreOptions = options?.type === type ? options.list : [];
  // Türde verisi olmayan filtre / sıralama gizlenir (müzikte puan, podcastte yıl); seçim saklanır.
  const sup = discoverSupports(type);
  const shown = normalizeDiscover({ type, years, minRating, sort });
  // Yalnızca seçili tür / alt türde sonucu olan ülkeler (ör. Hint animasyon dizisi yoksa Hindistan yok); seçili ülke
  // her zaman görünür kalır ki kaldırılabilsin. Bilgi gelene kadar (ya da alınamazsa) türün bütün ülkeleri.
  // Seçili süzgeç sayısı (türün gösterdikleri); "Süzgeçleri temizle" hepsini tek dokunuşta kaldırır.
  const activeFilters =
    genres.length +
    (shown.years !== "all" ? 1 : 0) +
    (shown.minRating ? 1 : 0) +
    (sup.country && country ? 1 : 0) +
    (sup.providers ? providers.length : 0) +
    (sup.language && language ? 1 : 0);
  const clearFilters = () =>
    change(() => {
      setGenres([]);
      setYears("all");
      setMinRating(0);
      setCountry(null);
      setLanguage(null);
      if (sup.providers && providers.length) {
        setProviders([]);
        void saveProviders([]);
      }
    });

  // Seçili dil sonuçsuz kalsa da görünür (kaldırılabilsin).
  const languages = (() => {
    const list = languageOptions?.key === languageKey ? languageOptions.list : [];
    return language && !list.includes(language) ? [...list, language] : list;
  })();
  const countries = (() => {
    const all = discoverCountries(type);
    const avail = countryOptions?.key === countryKey ? countryOptions.list : null;
    return all.filter((c) => !avail || avail.includes(c) || c === country);
  })();

  // Filtre değişince ilk sayfaya dön.
  const change = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const header = (
    <View style={styles.filters}>
      {/* Reels burada: fragmanlarla "izlesem mi, okusam mı?" kararı. */}
      <Link href="/reels" asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }} testID="discover-reels">
          <View style={styles.reels}>
            <Ionicons name="play-circle" size={20} color={colors.accent} />
            <Text style={styles.reelsText} numberOfLines={1}>
              <Text style={styles.reelsTitle}>{t("discover.reels")}</Text>
              {"  "}
              <Text style={styles.reelsSub}>{t("discover.reelsSub")}</Text>
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </View>
        </Pressable>
      </Link>
      <TypePicker
        types={types}
        value={type}
        onChange={(x) =>
          change(() => {
            setType(x);
            void saveType(x);
            setGenres([]);
            setLanguage(null);
            // Yeni türde olmayan ülke (ör. filmden mangaya geçerken Türkiye) bırakılır.
            if (country && !(discoverCountries(x) as readonly string[]).includes(country)) setCountry(null);
          })
        }
      />
      {genreOptions.length ? (
        <>
          <Text style={styles.section}>{t("discover.genre")}</Text>
          <View style={styles.wrap}>
            <Chip
              small
              label={t("searchFilters.everything")}
              on={genres.length === 0}
              onPress={() => change(() => setGenres([]))}
            />
            {genreOptions.map((g) => (
              <Chip
                key={g}
                small
                label={genreLabel(g)}
                on={genres.includes(g)}
                onPress={() =>
                  change(() => setGenres((p) => (p.includes(g) ? p.filter((x) => x !== g) : [...p, g].slice(0, 6))))
                }
              />
            ))}
          </View>
        </>
      ) : null}
      {sup.country ? (
        <>
          <Text style={styles.section}>{t("discover.country")}</Text>
          <View style={styles.wrap}>
            <Chip
              small
              label={t("searchFilters.everything")}
              on={country === null}
              onPress={() => change(() => setCountry(null))}
            />
            {countries.map((c) => (
              <Chip
                key={c}
                small
                label={t(`discover.countries.${c}`)}
                on={country === c}
                onPress={() => change(() => setCountry(country === c ? null : c))}
              />
            ))}
          </View>
        </>
      ) : null}
      {sup.language && languages.length ? (
        <>
          <Text style={styles.section}>{t(type === "book" ? "discover.editionLanguage" : "discover.language")}</Text>
          <View style={styles.wrap}>
            <Chip
              small
              label={t("searchFilters.everything")}
              on={language === null}
              onPress={() => change(() => setLanguage(null))}
            />
            {languages.map((l) => (
              <Chip
                key={l}
                small
                label={isNamedLanguage(l) ? t(`discover.languages.${l}`) : l.toUpperCase()}
                on={language === l}
                onPress={() => change(() => setLanguage(language === l ? null : l))}
              />
            ))}
          </View>
        </>
      ) : null}
      {sup.providers && providerOptions.length ? (
        <>
          <Text style={styles.section}>{t("discover.platform")}</Text>
          <View style={styles.wrap}>
            <Chip
              small
              label={t("searchFilters.everything")}
              on={providers.length === 0}
              onPress={() =>
                change(() => {
                  setProviders([]);
                  void saveProviders([]);
                })
              }
            />
            {providerOptions.map((pr) => (
              <Chip
                key={pr.id}
                small
                label={shortProvider(pr.name)}
                on={providers.includes(pr.id)}
                onPress={() =>
                  change(() => {
                    const next = providers.includes(pr.id)
                      ? providers.filter((x) => x !== pr.id)
                      : [...providers, pr.id].slice(0, 8);
                    setProviders(next);
                    void saveProviders(next);
                  })
                }
              />
            ))}
          </View>
          <Text style={styles.credit}>{t("discover.platformCredit")}</Text>
        </>
      ) : null}
      {sup.year ? (
        <>
          <Text style={styles.section}>{t("searchFilters.releaseYear")}</Text>
          <View style={styles.wrap}>
            {YEARS.map((y) => (
              <Chip
                key={y}
                small
                label={y === "all" ? t("searchFilters.everything") : t(`searchFilters.year.${y}`)}
                on={shown.years === y}
                onPress={() => change(() => setYears(y))}
              />
            ))}
          </View>
        </>
      ) : null}
      {sup.rating ? (
        <>
          <Text style={styles.section}>{t("searchFilters.rating")}</Text>
          <View style={styles.wrap}>
            {RATINGS.map((r) => (
              <Chip
                key={r}
                small
                label={r === 0 ? t("searchFilters.everything") : `${r}+ ★`}
                on={shown.minRating === r}
                onPress={() => change(() => setMinRating(r))}
              />
            ))}
          </View>
        </>
      ) : null}
      <View style={styles.sortRow}>
        <Text style={styles.sortLabel}>{t("search.sortBy")}</Text>
        {SORTS.filter((s) => (s !== "rating" || sup.rating) && (s !== "newest" || sup.year)).map((s) => (
          <Pressable key={s} onPress={() => change(() => setSort(s))} hitSlop={6}>
            <Text style={[styles.sortOption, s === shown.sort && styles.sortOn]}>
              {t(type === "article" && s === "popular" ? "discover.sort.mostCited" : `discover.sort.${s}`)}
            </Text>
          </Pressable>
        ))}
        {activeFilters ? (
          <Pressable onPress={clearFilters} hitSlop={6} style={styles.clear} accessibilityRole="button">
            <Text style={styles.clearText}>{t("discover.clearFilters", { count: activeFilters })}</Text>
          </Pressable>
        ) : null}
      </View>
      {!pick.picked && current && current.results.length > 1 ? <PickButton onPress={() => pick.start()} /> : null}
      {loadingFirst ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
      {current?.error ? <Text style={styles.message}>{t("discover.failed")}</Text> : null}
      {current && !current.error && current.results.length === 0 ? (
        <Text style={styles.message}>{t("discover.empty")}</Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerfClip}
        {...scroll}
        data={(current?.results ?? []).filter((r) => !unwanted.has(r.id))}
        keyExtractor={(item, i) => `${item.id}-${i}`}
        ListHeaderComponent={header}
        renderItem={({ item }) =>
          pick.picked ? (
            <PickRow on={pick.picked.has(item.id)} onPress={() => pick.toggle(item)}>
              <MediaRow item={item} />
            </PickRow>
          ) : (
            <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
              <Pressable
                style={({ pressed }) => pressed && { opacity: 0.6 }}
                onLongPress={() =>
                  media.open({ id: item.id, type: item.type, title: item.title, ytKind: item.ytKind }, [
                    { label: t("search.pick.select"), icon: "checkbox-outline", onPress: () => pick.start(item) },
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
        ListFooterComponent={
          current?.hasMore ? (
            <Pressable onPress={() => setPage((p) => p + 1)} disabled={loadingMore} style={styles.more}>
              {loadingMore ? (
                <ActivityIndicator color={colors.textMuted} />
              ) : (
                <Text style={styles.moreText}>{t("discover.more")}</Text>
              )}
            </Pressable>
          ) : undefined
        }
        contentContainerStyle={styles.list}
      />
      {pick.bar}
      {media.menu}
      <ScrollButton to="up" visible={far && !pick.picked} onPress={() => toTop()} />
    </SafeAreaView>
  );
}

function Chip({ label, on, onPress, small }: { label: string; on: boolean; onPress: () => void; small?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, small && styles.chipSmall, on && styles.chipOn]}>
      <Text style={[styles.chipText, small && styles.chipTextSmall, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  filters: { gap: 10, marginBottom: 12 },
  reels: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  reelsText: { flex: 1 },
  reelsTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  reelsSub: { color: colors.textMuted, fontSize: 13 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  section: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 6,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSmall: { paddingHorizontal: 11, paddingVertical: 5 },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  chipTextSmall: { fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: colors.text },
  credit: { color: colors.textMuted, fontSize: 11 },
  clear: { marginLeft: "auto" },
  clearText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 8,
  },
  sortLabel: { color: colors.textMuted, fontSize: 13 },
  sortOption: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortOn: { color: colors.accent, fontWeight: "800" },
  spinner: { marginTop: 24 },
  message: {
    color: colors.textMuted,
    fontSize: 15,
    marginTop: 24,
    textAlign: "center",
  },
  separator: { height: 1, backgroundColor: colors.border },
  more: {
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  moreText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
});
