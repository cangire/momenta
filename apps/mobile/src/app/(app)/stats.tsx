import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { mediaTypeLabels } from "@/lib/labels";
import { formatNumber, t } from "@/lib/i18n";
import { genreLabel } from "@/lib/genres";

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
}

const doneLabel = (type: MediaType) => t(`stats.done.${type}`);

const hours = (min: number) => formatNumber(Math.round(min / 60));

/** İstatistiklerim: tür bazında sayılar, saatler, sevdiğin türler, puan dağılımı ve yıl özeti. */
export default function StatsScreen() {
  const [stats, setStats] = useState<Stats | null | undefined>(undefined);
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
  const yearTotal = stats.year.reduce((n, y) => n + y.count, 0);

  async function shareYear() {
    const lines = stats!.year.map((y) => `• ${y.count} ${doneLabel(y.type)}`);
    if (stats!.game_minutes) lines.push(`• ${t("stats.gameHoursLine", { hours: hours(stats!.game_minutes) })}`);
    const genres = stats!.top_genres.slice(0, 3).map((g) => g.genre);
    await Share.share({
      message: `${t("stats.shareTitle", { year })}\n\n${lines.join("\n")}${genres.length ? `\n\n${t("stats.shareGenres", { genres: genres.join(", ") })}` : ""}`,
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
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
          {stats.game_minutes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{hours(stats.game_minutes)}</Text>
              <Text style={styles.bigLabel}>{t("stats.gameHours")}</Text>
            </View>
          ) : null}
          {stats.movie_minutes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{hours(stats.movie_minutes)}</Text>
              <Text style={styles.bigLabel}>{t("stats.movieHours")}</Text>
            </View>
          ) : null}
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

        {/* Türler */}
        <Text style={styles.section}>{t("stats.byType")}</Text>
        {stats.by_type.map((row) => (
          <View key={row.type} style={styles.typeRow}>
            <Text style={styles.typeName}>{mediaTypeLabels()[row.type]}</Text>
            <Text style={styles.typeNums}>
              {t("stats.typeNums", { done: row.completed, ongoing: row.in_progress, planned: row.planned })}
              {row.avg_rating ? `  ★ ${row.avg_rating}` : ""}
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
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topRow}>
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
  content: { padding: 20, paddingTop: 100, gap: 10, paddingBottom: 40 },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  yearCard: { backgroundColor: colors.accent, borderRadius: 16, padding: 16, gap: 12 },
  yearTitle: { color: colors.text, fontSize: 20, fontWeight: "900" },
  yearGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  yearItem: { minWidth: "28%" },
  yearNumber: { color: colors.text, fontSize: 28, fontWeight: "900" },
  yearLabel: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  share: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "rgba(0,0,0,0.25)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  shareText: { color: colors.text, fontSize: 13, fontWeight: "800" },
  bigRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  big: { flexGrow: 1, minWidth: "45%", backgroundColor: colors.surface, borderRadius: 12, padding: 14 },
  bigNumber: { color: colors.text, fontSize: 24, fontWeight: "900" },
  bigLabel: { color: colors.textMuted, fontSize: 12 },
  section: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 16 },
  typeRow: { paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  typeName: { color: colors.text, fontSize: 15, fontWeight: "700" },
  typeNums: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipTop: { backgroundColor: colors.accent },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  chipCount: { color: colors.textSoft, fontWeight: "500" },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: 120, marginTop: 6 },
  barCol: { alignItems: "center", flex: 1, gap: 4 },
  barCount: { color: colors.textMuted, fontSize: 10 },
  bar: { width: 16, borderRadius: 4, backgroundColor: "#FBBF24" },
  barLabel: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  topRow: { gap: 12 },
  topCard: { width: 90 },
  topPoster: { width: 90, height: 135, borderRadius: 8, backgroundColor: colors.surface },
  topTitle: { color: colors.text, fontSize: 12, fontWeight: "700", marginTop: 4 },
  topRating: { color: "#FBBF24", fontSize: 12, fontWeight: "800" },
});
