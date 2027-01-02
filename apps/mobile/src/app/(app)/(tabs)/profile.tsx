import Ionicons from "@expo/vector-icons/Ionicons";
import { isSquareCover, type MediaType } from "@momenta/shared";
import { Link, router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { formatNumber, t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { BadgesSection } from "@/components/badges-section";
import { PersonAvatar } from "@/components/people-row";
import { ListsShelf } from "@/components/lists-shelf";
import { SeasonCard } from "@/components/season-card";
import { SupporterBadge } from "@/components/supporter-badge";
import { SEASONS, useSupporterSeason } from "@/lib/supporter-theme";
import { UserCreations } from "@/components/user-creations";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import {
  getLibraryStats,
  getRecentActivity,
  getTypeCovers,
  type ActivityItem,
  type LibraryStatRow,
  type TypeCover,
  type TypeCovers,
} from "@/lib/profile";
import { logError } from "@/lib/report-error";
import { getFollowCounts } from "@/lib/social";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel } from "@/lib/labels";
import { useTabRepress } from "@/lib/use-scroll-top";
import { shareLink } from "@/lib/share";

/** Her tür için "bitirdim" ve "devam ediyorum" sayaçlarının etiketi. */
const statCards = (): { type: MediaType; done: string; doing: string }[] => [
  { type: "movie", done: t("profile.movieDone"), doing: t("profile.watching") },
  { type: "tv", done: t("profile.tvDone"), doing: t("profile.watching") },
  { type: "anime", done: t("profile.animeDone"), doing: t("profile.watching") },
  { type: "manga", done: t("profile.mangaDone"), doing: t("profile.reading") },
  { type: "novel", done: t("profile.novelDone"), doing: t("profile.reading") },
  { type: "game", done: t("profile.gameDone"), doing: t("profile.playing") },
  { type: "book", done: t("profile.bookDone"), doing: t("profile.reading") },
  { type: "article", done: t("profile.articleDone"), doing: t("profile.reading") },
  { type: "music", done: t("profile.musicDone"), doing: t("profile.listening") },
  { type: "podcast", done: t("profile.podcastDone"), doing: t("profile.listening") },
  { type: "audiobook", done: t("profile.audiobookDone"), doing: t("profile.listening") },
  { type: "comic", done: t("profile.comicDone"), doing: t("profile.reading") },
  { type: "youtube", done: t("profile.youtubeDone"), doing: t("profile.watching") },
];

const RECENT = 2;

export default function ProfileScreen() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const [stats, setStats] = useState<LibraryStatRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  const [covers, setCovers] = useState<TypeCovers>({});
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  // Son hareketler kısa başlar (son 2); kullanıcı isterse açar.
  const [showAll, setShowAll] = useState(false);
  const [counts, setCounts] = useState<{ followers: number; following: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      Promise.all([getLibraryStats(userId), getRecentActivity(userId), getFollowCounts(userId)])
        .then(([s, a, c]) => {
          if (cancelled) return;
          setStats(s);
          setActivity(a);
          setCounts(c);
          setFailed(false);
          // Kapaklar süs: gelmezse kart yalnızca sayıyla kalır.
          return getTypeCovers(userId, s)
            .then((x) => !cancelled && setCovers(x))
            .catch((e) => logError(e, "profile.covers"));
        })
        .catch(() => !cancelled && setFailed(true));
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [userId, attempt]),
  );

  const { list: scroll } = useTabRepress();
  const season = useSupporterSeason(userId, profile?.is_supporter);

  const count = (type: MediaType, pred: (r: LibraryStatRow) => boolean) =>
    (stats ?? []).filter((r) => r.type === type && pred(r)).reduce((n, r) => n + r.items, 0);
  const totalItems = (stats ?? []).reduce((n, r) => n + r.items, 0);
  const playHours = Math.round((stats ?? []).reduce((n, r) => n + r.playtime_minutes, 0) / 60);
  const owned = (stats ?? []).filter((r) => r.owned).reduce((n, r) => n + r.items, 0);

  if (!profile) return null;
  const name = profile.display_name ?? profile.username;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView {...scroll} contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <TopIcon icon="person-add-outline" label={t("findFriends.open")} href="/find-friends" />
          <TopIcon icon="chatbubbles-outline" label={t("profile.inbox")} href="/inbox" />
          <TopIcon icon="stats-chart-outline" label={t("profile.stats")} href="/stats" />
          <Pressable
            onPress={() => shareLink("user", profile.username, t("share.profileText", { name }))}
            style={({ pressed }) => [styles.topIcon, pressed && { opacity: 0.6 }]}
            hitSlop={6}
            accessibilityLabel={t("share.action")}
          >
            <Ionicons name="share-outline" size={22} color={colors.text} />
          </Pressable>
          <TopIcon icon="settings-outline" label={t("profile.settings")} href="/settings" />
        </View>
        <SeasonCard season={season}>
          <View style={styles.identity}>
            <PersonAvatar name={name} photoUrl={profile.avatar_url} size={84} />
            <View style={styles.flex}>
              <Text style={styles.name}>{name}</Text>
              {profile.is_supporter ? <SupporterBadge emoji={season ? SEASONS[season].emojis[0] : undefined} /> : null}
              <Text style={styles.username}>@{profile.username}</Text>
              {counts ? (
                <View style={styles.counts}>
                  <Pressable
                    onPress={() => router.push({ pathname: "/follows", params: { tab: "followers" } })}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text style={styles.countText}>
                      <Text style={styles.countValue}>{counts.followers}</Text>{" "}
                      {t("userScreen.followers", { count: counts.followers })}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push({ pathname: "/follows", params: { tab: "following" } })}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text style={styles.countText}>
                      <Text style={styles.countValue}>{counts.following}</Text> {t("userScreen.following")}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              <Link href="/profile-edit" asChild>
                <Pressable style={styles.editButton} hitSlop={6}>
                  <Text style={styles.editText}>{t("profile.edit")}</Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </SeasonCard>

        {stats === null && failed ? (
          <LoadError onRetry={retry} style={styles.spinner} />
        ) : stats === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : (
          <>
            <View style={styles.summary}>
              <Summary value={totalItems} label={t("profile.entries")} />
              {/* Sıfır olanlar gösterilmez (oyunu / fiziksel kopyası olmayan için boş kutu). */}
              {owned > 0 ? <Summary value={owned} label={t("profile.owned")} /> : null}
              {playHours > 0 ? <Summary value={playHours} label={t("profile.playHours")} /> : null}
            </View>

            <View style={styles.grid}>
              {statCards().map((c) => {
                const done = count(c.type, (r) => r.status === "completed");
                const doing = count(c.type, (r) => r.status === "in_progress");
                if (done === 0 && doing === 0) return null;
                const openList = (section: "done" | "now") =>
                  router.push({ pathname: "/user-library", params: { userId, name: "", section, type: c.type } });
                return (
                  <View key={c.type} style={styles.statCard}>
                    <Pressable
                      onPress={() => openList(done > 0 ? "done" : "now")}
                      accessibilityRole="button"
                      style={({ pressed }) => pressed && { opacity: 0.6 }}
                    >
                      <Text style={styles.statValue}>{done}</Text>
                      <Text style={styles.statLabel}>{c.done}</Text>
                      <Covers type={c.type} items={covers[c.type]} />
                    </Pressable>
                    {doing > 0 ? (
                      <Pressable onPress={() => openList("now")} accessibilityRole="button" hitSlop={6}>
                        <Text style={styles.statSub}>
                          {doing} {c.doing}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {userId ? <BadgesSection userId={userId} own supporter={profile.is_supporter} /> : null}
        {session ? <UserCreations userId={session.user.id} title={t("profile.creations")} /> : null}
        {userId ? <ListsShelf userId={userId} own title={t("profile.lists")} /> : null}

        {activity.length > 0 ? (
          <>
            <Pressable onPress={() => setShowAll((v) => !v)} style={styles.sectionRow} hitSlop={6}>
              <Text style={styles.sectionTitle}>{t("profile.recent")}</Text>
              {activity.length > RECENT ? (
                <Text style={styles.more}>
                  {showAll ? t("profile.less") : `${t("profile.all")} (${activity.length})`}
                </Text>
              ) : null}
            </Pressable>
            {(showAll ? activity : activity.slice(0, RECENT)).map((a, i) => (
              <Link
                key={`${a.kind}-${a.media.id}-${i}`}
                href={{ pathname: "/media/[id]", params: { id: a.media.id } }}
                asChild
              >
                <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                  <View style={styles.activity}>
                    {a.media.posterUrl ? (
                      <PosterImage
                        source={a.media.posterUrl}
                        title={a.media.title}
                        type={a.media.type}
                        style={styles.thumb}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={styles.thumb} />
                    )}
                    <View style={styles.flex}>
                      <Text style={styles.activityTitle} numberOfLines={1}>
                        {a.media.title}
                      </Text>
                      <Text style={styles.activityMeta} numberOfLines={2}>
                        {a.kind === "review"
                          ? t("userScreen.activityReview", { body: a.body })
                          : `${libraryStatusLabel(a.media.type, a.status!)}${a.rating ? ` · ★ ${a.rating}/10` : ""}`}
                      </Text>
                    </View>
                    <Text style={styles.time}>{timeAgoTr(a.at)}</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function TopIcon({ icon, label, href }: { icon: keyof typeof Ionicons.glyphMap; label: string; href: Href }) {
  return (
    <Pressable
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.topIcon, pressed && { opacity: 0.6 }]}
      hitSlop={6}
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

/** Karttaki sayının neler olduğu: son üç kapak; hiç kapağı yoksa (makale) son başlık. */
function Covers({ type, items }: { type: MediaType; items?: TypeCover[] }) {
  if (!items?.length) return null;
  const withPoster = items.filter((i) => i.posterUrl);
  if (withPoster.length === 0) {
    return (
      <Text style={styles.coverTitle} numberOfLines={2}>
        {items[0].title}
      </Text>
    );
  }
  return (
    <View style={styles.covers}>
      {withPoster.map((i) => (
        <PosterImage
          key={i.id}
          source={i.posterUrl!}
          type={type}
          style={[styles.cover, isSquareCover(type) && styles.coverSquare]}
          contentFit="cover"
          accessibilityLabel={i.title}
        />
      ))}
    </View>
  );
}

function Summary({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.summaryValue}>{formatNumber(value)}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48 },
  flex: { flex: 1 },
  spinner: { marginTop: 24 },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  more: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  topBar: { flexDirection: "row", justifyContent: "flex-end", gap: 6 },
  topIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  identity: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 8 },
  name: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  username: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  counts: { flexDirection: "row", gap: 16, marginTop: 4 },
  countText: { color: colors.textMuted, fontSize: 14 },
  countValue: { color: colors.text, fontWeight: "800" },
  editButton: {
    alignSelf: "flex-start",
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  editText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  summary: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 20,
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryValue: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  summaryLabel: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  statCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, width: "48%", flexGrow: 1 },
  statValue: { color: colors.text, fontSize: 26, fontFamily: fonts.display },
  statLabel: { color: colors.textSoft, fontSize: 13, fontWeight: "600" },
  statSub: { color: colors.accent, fontSize: 12, fontWeight: "700", marginTop: 8 },
  covers: { flexDirection: "row", gap: 6, marginTop: 10 },
  cover: { width: 38, height: 57, borderRadius: 4, backgroundColor: colors.bg },
  coverSquare: { height: 38 },
  coverTitle: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  sectionTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 28, marginBottom: 8 },
  activity: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  thumb: { width: 36, height: 54, borderRadius: 4, backgroundColor: colors.surface },
  activityTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  activityMeta: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  time: { color: colors.textMuted, fontSize: 12 },
  chevron: { color: colors.textMuted, fontSize: 20 },
});
