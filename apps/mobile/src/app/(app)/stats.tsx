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

interface Stats {
  by_type: { type: MediaType; completed: number; in_progress: number; planned: number; avg_rating: number | null }[];
  game_minutes: number;
  movie_minutes: number;
  episodes: number;
  top_genres: { genre: string; count: number }[];
  ratings: Record<string, number>;
  top_rated: { id: string; type: MediaType; title: string; poster_url: string | null; rating: number }[];
  year: { type: MediaType; count: number }[];
  total: number;
}

const DONE: Record<MediaType, string> = {
  movie: "film izledin",
  tv: "dizi izledin",
  anime: "anime izledin",
  game: "oyun oynadın",
  book: "kitap okudun",
  article: "makale okudun",
  music: "albüm/şarkı dinledin",
  podcast: "podcast dinledin",
};

const hours = (min: number) => Math.round(min / 60).toLocaleString("tr-TR");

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
        <Text style={styles.muted}>İstatistikler yüklenemedi.</Text>
      </View>
    );
  }

  const maxRating = Math.max(1, ...Object.values(stats.ratings));
  const yearTotal = stats.year.reduce((n, y) => n + y.count, 0);

  async function shareYear() {
    const lines = stats!.year.map((y) => `• ${y.count} ${DONE[y.type]}`);
    if (stats!.game_minutes) lines.push(`• ${hours(stats!.game_minutes)} saat oyun`);
    const genres = stats!.top_genres.slice(0, 3).map((g) => g.genre);
    await Share.share({
      message: `Momenta ${year} özetim\n\n${lines.join("\n")}${genres.length ? `\n\nEn sevdiğim türler: ${genres.join(", ")}` : ""}`,
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Yıl özeti */}
        <View style={styles.yearCard}>
          <Text style={styles.yearTitle}>{year} özetin</Text>
          {yearTotal ? (
            <>
              <View style={styles.yearGrid}>
                {stats.year.map((y) => (
                  <View key={y.type} style={styles.yearItem}>
                    <Text style={styles.yearNumber}>{y.count}</Text>
                    <Text style={styles.yearLabel}>{DONE[y.type]}</Text>
                  </View>
                ))}
              </View>
              <Pressable onPress={shareYear} style={styles.share}>
                <Ionicons name="share-outline" size={16} color={colors.text} />
                <Text style={styles.shareText}>Özetimi paylaş</Text>
              </Pressable>
            </>
          ) : (
            <Text style={styles.muted}>
              Bu yıl henüz bitirdiğin bir şey yok. İzledim / Okudum / Oynadım işaretledikçe dolar.
            </Text>
          )}
        </View>

        {/* Büyük sayılar */}
        <View style={styles.bigRow}>
          <View style={styles.big}>
            <Text style={styles.bigNumber}>{stats.total.toLocaleString("tr-TR")}</Text>
            <Text style={styles.bigLabel}>kütüphanende</Text>
          </View>
          {stats.game_minutes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{hours(stats.game_minutes)}</Text>
              <Text style={styles.bigLabel}>saat oyun</Text>
            </View>
          ) : null}
          {stats.movie_minutes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{hours(stats.movie_minutes)}</Text>
              <Text style={styles.bigLabel}>saat film</Text>
            </View>
          ) : null}
          {stats.episodes ? (
            <View style={styles.big}>
              <Text style={styles.bigNumber}>{stats.episodes.toLocaleString("tr-TR")}</Text>
              <Text style={styles.bigLabel}>bölüm</Text>
            </View>
          ) : null}
        </View>

        {/* Türler */}
        <Text style={styles.section}>Türe göre</Text>
        {stats.by_type.map((t) => (
          <View key={t.type} style={styles.typeRow}>
            <Text style={styles.typeName}>{mediaTypeLabels()[t.type]}</Text>
            <Text style={styles.typeNums}>
              {t.completed} bitti · {t.in_progress} devam · {t.planned} sırada
              {t.avg_rating ? `  ★ ${t.avg_rating}` : ""}
            </Text>
          </View>
        ))}

        {/* Sevdiğin türler */}
        {stats.top_genres.length ? (
          <>
            <Text style={styles.section}>En sevdiğin türler</Text>
            <View style={styles.chips}>
              {stats.top_genres.map((g, i) => (
                <View key={g.genre} style={[styles.chip, i === 0 && styles.chipTop]}>
                  <Text style={styles.chipText}>
                    {g.genre} <Text style={styles.chipCount}>{g.count}</Text>
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {/* Puan dağılımı */}
        {Object.keys(stats.ratings).length ? (
          <>
            <Text style={styles.section}>Puanların</Text>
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
            <Text style={styles.section}>En yüksek puan verdiklerin</Text>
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
