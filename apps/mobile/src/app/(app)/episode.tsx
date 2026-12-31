import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommunityComments } from "@/components/community-comments";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import {
  getEpisodePage,
  getEpisodeTalks,
  hasReached,
  neighbour,
  type EpisodePage,
  type EpisodeTalk,
} from "@/lib/episode-talk";
import { t } from "@/lib/i18n";

const whole = (v: string | undefined) => Math.max(1, Number.parseInt(v ?? "", 10) || 1);

/** Tek bölümün yorumları. O bölüme gelmemiş olana başkalarının yorumları kapalı gelir, dokununca açılır. */
export default function EpisodeScreen() {
  const params = useLocalSearchParams<{ media: string; season?: string; episode?: string }>();
  const mediaId = params.media;
  const season = whole(params.season);
  const episode = whole(params.episode);
  const key = `${mediaId}:${season}:${episode}`;
  const [state, setState] = useState<{ key: string; page: EpisodePage | null; talks: EpisodeTalk[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getEpisodePage({ mediaId, season, episode }), getEpisodeTalks(mediaId)])
      .then(([page, talks]) => !cancelled && setState({ key, page, talks: talks ?? [] }))
      .catch(() => !cancelled && setState({ key, page: null, talks: [] }));
    return () => {
      cancelled = true;
    };
  }, [mediaId, season, episode, key]);

  const current = state?.key === key ? state : null;
  if (!current) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  const page = current.page;
  if (!page) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("episodeTalk.notFound")}</Text>
      </View>
    );
  }
  const at = { season, episode };
  const manySeasons = (page.seasons?.length ?? 0) > 1 || season > 1;
  const label = (p: { season: number; episode: number }) =>
    manySeasons
      ? t("libraryPoster.progress", { season: p.season, episode: p.episode })
      : t("libraryPoster.episode", { n: p.episode });
  const go = (p: { season: number; episode: number }) =>
    router.setParams({ season: String(p.season), episode: String(p.episode) });
  const prev = neighbour(page.seasons, at, -1);
  const next = neighbour(page.seasons, at, 1);
  const others = current.talks.filter((x) => x.season !== season || x.episode !== episode);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        <Link href={{ pathname: "/media/[id]", params: { id: page.media.id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View style={styles.media}>
              {page.media.posterUrl ? (
                <PosterImage
                  source={page.media.posterUrl}
                  title={page.media.title}
                  type={page.media.type}
                  style={styles.poster}
                  contentFit="cover"
                />
              ) : null}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>
                  {page.media.title}
                </Text>
                <Text style={styles.episode}>
                  {manySeasons ? `${t("episodeProgress.seasonN", { n: season })} · ` : ""}
                  {t("episodeProgress.episodeN", { n: episode })}
                </Text>
              </View>
            </View>
          </Pressable>
        </Link>
        <View style={styles.nav}>
          <NavButton
            icon="chevron-back"
            label={prev ? label(prev) : null}
            a11y={t("episodeTalk.previous")}
            onPress={() => prev && go(prev)}
          />
          <NavButton
            icon="chevron-forward"
            label={next ? label(next) : null}
            a11y={t("episodeTalk.next")}
            onPress={() => next && go(next)}
          />
        </View>
        <CommunityComments
          key={page.id}
          targetType="episode"
          targetId={page.id}
          episode={{ mediaId, season, episode }}
          spoilerGuard={!hasReached(page.viewer, at)}
        />
        {others.length > 0 ? (
          <View style={styles.others}>
            <Text style={styles.othersTitle}>{t("episodeTalk.others")}</Text>
            <View style={styles.chips}>
              {others.map((x) => (
                <Pressable
                  key={`${x.season}:${x.episode}`}
                  onPress={() => go(x)}
                  style={styles.chip}
                  accessibilityRole="button"
                >
                  <Text style={styles.chipText}>{label(x)}</Text>
                  <Ionicons name="chatbubble-outline" size={12} color={colors.textMuted} />
                  <Text style={styles.muted}>{x.count}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function NavButton({
  icon,
  label,
  a11y,
  onPress,
}: {
  icon: "chevron-back" | "chevron-forward";
  label: string | null;
  a11y: string;
  onPress: () => void;
}) {
  if (!label) return <View />;
  const arrow = <Ionicons name={icon} size={16} color={colors.text} />;
  return (
    <Pressable
      onPress={onPress}
      style={styles.navButton}
      accessibilityRole="button"
      accessibilityLabel={`${a11y}: ${label}`}
    >
      {icon === "chevron-back" ? arrow : null}
      <Text style={styles.navText}>{label}</Text>
      {icon === "chevron-forward" ? arrow : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: 24 },
  content: { padding: 16, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 18 },
  flex: { flex: 1, gap: 4 },
  muted: { color: colors.textMuted, fontSize: 13 },
  media: { flexDirection: "row", gap: 14, alignItems: "center" },
  poster: { width: 60, height: 90, borderRadius: 8 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  episode: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  nav: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  navButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  navText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  others: { gap: 10 },
  othersTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
});
