import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FallbackCover } from "@/components/fallback-cover";
import { FinishedCalendar } from "@/components/finished-calendar";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { supabase } from "@/lib/supabase";
import { mediaTypeLabels } from "@/lib/labels";
import { formatNumber, t } from "@/lib/i18n";
import { genreLabel } from "@/lib/genres";
import { useAuth } from "@/providers/auth-provider";

interface Stats {
  by_type: { type: MediaType; completed: number; in_progress: number; planned: number; avg_rating: number | null }[];
  game_minutes: number;
  movie_minutes: number;
  episodes: number;
  /** Okunan manga bölümü / novel cildi (eski sunucuda yok). */
  chapters?: number;
  volumes?: number;
  issues?: number;
  top_genres: { genre: string; count: number }[];
  ratings: Record<string, number>;
  top_rated: { id: string; type: MediaType; title: string; poster_url: string | null; rating: number }[];
  year: { type: MediaType; count: number }[];
  total: number;
  /** Türe göre tahmini süre, dakika (eski sunucuda yok). */
  minutes?: Partial<Record<MediaType, number>>;
  /** Eser bazında süre, çoktan aza (eski sunucuda yok). units: izlenen bölüm / okunan bölüm, cilt, sayı. */
  top_time?: {
    id: string;
    type: MediaType;
    title: string;
    poster_url: string | null;
    minutes: number;
    units: number;
  }[];
}

type TimeGroup = "watch" | "read" | "play" | "listen";

/** Süre grupları: izleme, okuma, oyun, dinleme. */
const TIME_GROUPS: { key: TimeGroup; icon: keyof typeof Ionicons.glyphMap; types: MediaType[] }[] =
  [
    { key: "watch", icon: "tv-outline", types: ["movie", "tv", "anime", "youtube"] },
    { key: "read", icon: "book-outline", types: ["book", "manga", "novel", "comic", "article"] },
    { key: "play", icon: "game-controller-outline", types: ["game"] },
    { key: "listen", icon: "headset-outline", types: ["audiobook", "music", "podcast"] },
  ];

const doneLabel = (type: MediaType) => t(`stats.done.${type}`);

const hours = (min: number) => formatNumber(Math.round(min / 60));
/** "45 dk" / "12 sa". */
const duration = (min: number) =>
  min < 60 ? t("libraryPoster.minutes", { count: min }) : t("stats.hoursShort", { hours: hours(min) });
const unitsLabel = (type: MediaType, n: number) =>
  !n
    ? null
    : type === "novel"
      ? t("stats.unitVolumes", { n })
      : type === "comic"
        ? t("stats.unitIssues", { n })
        : type === "tv" || type === "anime" || type === "manga"
          ? t("stats.unitEpisodes", { n })
          : null;
const TOP_SHOWN = 8;

/** İstatistiklerim: tür bazında sayılar, saatler, sevdiğin türler, puan dağılımı ve yıl özeti. */
export default function StatsScreen() {
  const [stats, setStats] = useState<Stats | null | undefined>(undefined);
  const { session } = useAuth();
  const userId = session?.user.id;
  const [timeTab, setTimeTab] = useState<TimeGroup | null>(null);
  const [timeAll, setTimeAll] = useState(false);
  const year = new Date().getFullYear();

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("my_stats", { p_year: year }).then(({ data, error }) => {
      if (!cancelled) setStats(error ? null : (data as Stats));
    });
    return () => {
      cancelled = true;
    };
  }, [year]);

  if (stats === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (stats === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("stats.loadFailed")}</Text>
      </View>
    );
  }

  const maxRating = Math.max(1, ...Object.values(stats.ratings));
  // Eski sunucu: yalnızca film ve oyun dakikaları.
  const minutes: Partial<Record<MediaType, number>> = stats.minutes ?? {
    movie: stats.movie_minutes,
    game: stats.game_minutes,
  };
  const groups = TIME_GROUPS.map((g) => ({
    ...g,
    total: g.types.reduce((n, type) => n + (minutes[type] ?? 0), 0),
  })).filter((g) => g.total >= 60);
  const activeTab = groups.find((g) => g.key === timeTab) ?? groups[0];
  const timeRows = (stats.top_time ?? []).filter((r) => activeTab?.types.includes(r.type));
  const yearTotal = stats.year.reduce((n, y) => n + y.count, 0);

  async function shareYear() {
    const lines = stats!.year.map((y) => `• ${y.count} ${t(`stats.shared.${y.type}`)}`);
    for (const g of groups) {
      if (g.key === "watch") lines.push(`• ${t("stats.watchHoursLine", { hours: hours(g.total) })}`);
      if (g.key === "read") lines.push(`• ${t("stats.readHoursLine", { hours: hours(g.total) })}`);
      if (g.key === "play") lines.push(`• ${t("stats.gameHoursLine", { hours: hours(g.total) })}`);
    }
    const genres = stats!.top_genres.slice(0, 3).map((g) => g.genre);
    await Share.share({
      message: `${t("stats.shareTitle", { year })}\n\n${lines.join("\n")}${genres.length ? `\n\n${t("stats.shareGenres", { genres: genres.join(", ") })}` : ""}`,
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {userId ? <FinishedCalendar userId={userId} /> : null}

        {/* Yıl özeti */}
        <View style={styles.yearCard}>
          <Text style={styles.yearTitle}>{t("stats.yearTitle", { year })}</Text>
          {yearTotal ? (
            <>
              <View style={styles.yearGrid}>
                {stats.year.map((y) => (
                  <View key={y.type} style={styles.yearItem}>
                    <Text style={styles.yearNumber}>{y.count}</Text>
                    <Text style={styles.yearLabel}>{doneLabel(y.type)}</Text>
                  </View>
                ))}
              </View>
              <Link href={{ pathname: "/year-summary", params: { year: String(year) } }} asChild>
                <Pressable style={styles.share}>
                  <Ionicons name="sparkles" size={16} color={colors.text} />
                  <Text style={styles.shareText}>{t("yearSummary.open")}</Text>
                </Pressable>
              </Link>
              <Pressable onPress={shareYear} style={styles.share}>
                <Ionicons name="share-outline" size={16} color={colors.text} />
                <Text style={styles.shareText}>{t("stats.shareSummary")}</Text>
              </Pressable>
            </>
          ) : (
            <Text style={styles.muted}>{t("stats.yearEmpty")}</Text>
          )}
        </View>

        {/* Büyük sayılar */}
        <View style={styles.bigRow}>
          <View style={styles.big}>
            <Text style={styles.bigNumber}>{formatNumber(stats.total)}</Text>
            <Text style={styles.bigLabel}>{t("stats.inLibrary")}</Text>
          </View>
          {stats.episodes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{formatNumber(stats.episodes)}</Text>
              <Text style={styles.bigLabel}>{t("stats.episodes")}</Text>
            </View>
          ) : null}
          {stats.chapters ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{formatNumber(stats.chapters)}</Text>
              <Text style={styles.bigLabel}>{t("stats.chapters")}</Text>
            </View>
          ) : null}
          {stats.volumes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{formatNumber(stats.volumes)}</Text>
              <Text style={styles.bigLabel}>{t("stats.volumes")}</Text>
            </View>
          ) : null}
          {stats.issues ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{formatNumber(stats.issues)}</Text>
              <Text style={styles.bigLabel}>{t("stats.issues")}</Text>
            </View>
          ) : null}
        </View>

        {/* Zaman: izleme / okuma / oyun / dinleme saatleri */}
        {groups.length ? (
          <>
            <Text style={styles.section}>{t("stats.timeTitle")}</Text>
            <View style={styles.bigRow}>
              {groups.map((g) => (
                <View key={g.key} style={styles.big}>
                  <Ionicons name={g.icon} size={16} color={colors.accent} />
                  <Text style={styles.bigNumber}>{hours(g.total)}</Text>
                  <Text style={styles.bigLabel}>{t(`stats.${g.key}Hours`)}</Text>
                  <Text style={styles.timeSplit} numberOfLines={2}>
                    {g.types
                      .filter((type) => (minutes[type] ?? 0) >= 60)
                      .map((type) => `${mediaTypeLabels()[type]} ${t("stats.hoursShort", { hours: hours(minutes[type]!) })}`)
                      .join(" · ")}
                  </Text>
                </View>
              ))}
            </View>
            {/* Eser bazında: şu dizi şu kadar, şu oyun şu kadar */}
            {stats.top_time?.length && activeTab ? (
              <>
                <View style={styles.chips}>
                  {groups.map((g) => (
                    <Pressable
                      key={g.key}
                      onPress={() => {
                        setTimeTab(g.key);
                        setTimeAll(false);
                      }}
                      style={[styles.chip, g.key === activeTab.key && styles.chipTop]}
                    >
                      <Text style={styles.chipText}>{t(`stats.tab.${g.key}`)}</Text>
                    </Pressable>
                  ))}
                </View>
                {timeRows.slice(0, timeAll ? undefined : TOP_SHOWN).map((r) => (
                  <Link key={r.id} href={{ pathname: "/media/[id]", params: { id: r.id } }} asChild>
                    <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                      <View style={styles.timeRow}>
                      {r.poster_url ? (
                        <Image source={r.poster_url} style={styles.timeThumb} contentFit="cover" />
                      ) : (
                        <FallbackCover title={r.title} type={r.type} width={34} height={50} />
                      )}
                      <View style={styles.timeInfo}>
                        <Text style={styles.timeTitle} numberOfLines={1}>
                          {r.title}
                        </Text>
                        <Text style={styles.timeMeta} numberOfLines={1}>
                          {[mediaTypeLabels()[r.type], unitsLabel(r.type, r.units)].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      <Text style={styles.timeValue}>{duration(r.minutes)}</Text>
                      </View>
                    </Pressable>
                  </Link>
                ))}
                {timeRows.length > TOP_SHOWN ? (
                  <Pressable onPress={() => setTimeAll(!timeAll)} hitSlop={8}>
                    <Text style={styles.more}>{timeAll ? t("stats.showLess") : t("stats.showAll")}</Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}
            <Text style={styles.hint}>{t("stats.timeHint")}</Text>
          </>
        ) : null}

        {/* Türler */}
        <Text style={styles.section}>{t("stats.byType")}</Text>
        {stats.by_type.map((row) => (
          <View key={row.type} style={styles.typeRow}>
            <Text style={styles.typeName}>{mediaTypeLabels()[row.type]}</Text>
            <Text style={styles.typeNums}>
              {t("stats.typeNums", { done: row.completed, ongoing: row.in_progress, planned: row.planned })}
              {row.avg_rating ? `  ★ ${row.avg_rating}` : ""}
              {(minutes[row.type] ?? 0) >= 60
                ? `  · ${t("stats.hoursShort", { hours: hours(minutes[row.type]!) })}`
                : ""}
            </Text>
          </View>
        ))}

        {/* Sevdiğin türler */}
        {stats.top_genres.length ? (
          <>
            <Text style={styles.section}>{t("stats.topGenres")}</Text>
            <View style={styles.chips}>
              {stats.top_genres.map((g, i) => (
                <View key={g.genre} style={[styles.chip, i === 0 && styles.chipTop]}>
                  <Text style={styles.chipText}>
                    {genreLabel(g.genre)} <Text style={styles.chipCount}>{g.count}</Text>
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {/* Puan dağılımı */}
        {Object.keys(stats.ratings).length ? (
          <>
            <Text style={styles.section}>{t("stats.yourRatings")}</Text>
            <View style={styles.bars}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((r) => {
                const n = stats.ratings[String(r)] ?? 0;
                return (
                  <View key={r} style={styles.barCol}>
                    <Text style={styles.barCount}>{n || ""}</Text>
                    <View style={[styles.bar, { height: 4 + (n / maxRating) * 80 }]} />
                    <Text style={styles.barLabel}>{r}</Text>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        {/* En yüksek puanlıların */}
        {stats.top_rated.length ? (
          <>
            <Text style={styles.section}>{t("stats.topRated")}</Text>
            <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topRow}>
              {stats.top_rated.map((m) => (
                <Link key={m.id} href={{ pathname: "/media/[id]", params: { id: m.id } }} asChild>
                  <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                    <View style={styles.topCard}>
                      {m.poster_url ? (
                        <Image source={m.poster_url} style={styles.topPoster} contentFit="cover" />
                      ) : (
                        <FallbackCover title={m.title} type={m.type} width={90} height={135} />
                      )}
                      <Text style={styles.topTitle} numberOfLines={2}>
                        {m.title}
                      </Text>
                      <Text style={styles.topRating}>★ {m.rating}/10</Text>
                    </View>
                  </Pressable>
                </Link>
              ))}
            </ScrollView>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 10, paddingBottom: 40 },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  yearCard: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, gap: 12, marginTop: 16 },
  yearTitle: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  yearGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  yearItem: { minWidth: "28%" },
  yearNumber: { color: colors.text, fontSize: 28, fontFamily: fonts.display },
  yearLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  share: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: colors.accentFill,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  shareText: { color: colors.text, fontSize: 13, fontWeight: "800" },
  bigRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  big: { flexGrow: 1, minWidth: "45%", backgroundColor: colors.surface, borderRadius: 12, padding: 14 },
  bigNumber: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  bigLabel: { color: colors.textMuted, fontSize: 12 },
  timeSplit: { color: colors.textSoft, fontSize: 12, marginTop: 4 },
  hint: { color: colors.textSoft, fontSize: 12, lineHeight: 15 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  timeThumb: { width: 34, height: 50, borderRadius: 5, backgroundColor: colors.surface },
  timeInfo: { flex: 1 },
  timeTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  timeMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  timeValue: { color: colors.text, fontSize: 14, fontWeight: "800" },
  more: { color: colors.accent, fontSize: 13, fontWeight: "700", paddingVertical: 4 },
  section: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 16 },
  typeRow: { paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  typeName: { color: colors.text, fontSize: 15, fontWeight: "700" },
  typeNums: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipTop: { backgroundColor: colors.accentFill },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  chipCount: { color: colors.textSoft, fontWeight: "500" },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: 120, marginTop: 6 },
  barCol: { alignItems: "center", flex: 1, gap: 4 },
  barCount: { color: colors.textMuted, fontSize: 11 },
  bar: { width: 16, borderRadius: 4, backgroundColor: colors.star },
  barLabel: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  topRow: { gap: 12 },
  topCard: { width: 90 },
  topPoster: { width: 90, height: 135, borderRadius: 8, backgroundColor: colors.surface },
  topTitle: { color: colors.text, fontSize: 12, fontWeight: "700", marginTop: 4 },
  topRating: { color: colors.star, fontSize: 12, fontWeight: "800" },
});
