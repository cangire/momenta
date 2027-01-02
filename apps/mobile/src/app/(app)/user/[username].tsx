import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType, type UserSummary } from "@momenta/shared";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { BadgesSection } from "@/components/badges-section";
import { openChatWith } from "@/components/new-chat-sheet";
import { PersonAvatar } from "@/components/people-row";
import { ReportSheet } from "@/components/report-sheet";
import { ListsShelf } from "@/components/lists-shelf";
import { UserCreations } from "@/components/user-creations";
import { UserLibraryShelves } from "@/components/user-library-shelves";
import { SeasonCard } from "@/components/season-card";
import { SupporterBadge } from "@/components/supporter-badge";
import { SEASONS, useSupporterSeason } from "@/lib/supporter-theme";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { getLibraryStats, getRecentActivity, type ActivityItem, type LibraryStatRow } from "@/lib/profile";
import { timeAgoTr } from "@/lib/reviews";
import {
  blockUser,
  muteUser,
  follow,
  followsMe,
  getFollowCounts,
  getRelation,
  getUserByUsername,
  unblockUser,
  unmuteUser,
  unfollow,
} from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel } from "@/lib/labels";
import { nounKey } from "@/lib/feed-groups";
import { shareLink } from "@/lib/share";
import { markBlocked, markUnblocked } from "@/lib/blocked-store";

const DONE_TYPES: MediaType[] = [
  "movie",
  "tv",
  "anime",
  "manga",
  "novel",
  "game",
  "book",
  "article",
  "music",
  "podcast",
  "audiobook",
  "comic",
  "youtube",
];

interface State {
  user: UserSummary;
  counts: { followers: number; following: number };
  relation: { following: boolean; blocked: boolean; muted: boolean; requested: boolean };
  /** Seni takip ediyor: sen de onu takip ediyorsan mesaj yazabilirsin. */
  followsMe: boolean;
  stats: LibraryStatRow[];
  activity: ActivityItem[];
}

/** Başka bir kullanıcının herkese açık profili. */
export default function UserScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { session, profile } = useAuth();
  const myId = session?.user.id;
  const [state, setState] = useState<{ username: string; data: State | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const load = useCallback(async () => {
    if (!myId) return null;
    const user = await getUserByUsername(username);
    if (!user) return null;
    const [counts, relation, back, stats, activity] = await Promise.all([
      getFollowCounts(user.id),
      getRelation(myId, user.id),
      followsMe(myId, user.id).catch(() => false),
      getLibraryStats(user.id),
      getRecentActivity(user.id, 10),
    ]);
    return { user, counts, relation, followsMe: back, stats, activity };
  }, [myId, username]);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ username, data }))
      .catch(() => !cancelled && setState({ username, data: null }));
    return () => {
      cancelled = true;
    };
  }, [load, username]);

  const current = state?.username === username ? state : null;
  const season = useSupporterSeason(current?.data?.user.id, current?.data?.user.isSupporter);
  if (profile && username === profile.username) return <Redirect href="/profile" />;

  if (!current) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!current.data) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("userScreen.notFound")}</Text>
      </View>
    );
  }

  const { user, counts, relation, stats, activity } = current.data;
  const name = user.displayName ?? user.username;
  // Gizli hesap ve takipçisi değilsin: yalnızca ad, fotoğraf ve sayılar.
  const locked = user.isPrivate === true && !relation.following;
  const hidden = relation.blocked || locked;
  const reload = async () => {
    const data = await load();
    setState({ username, data });
  };

  async function toggleFollow() {
    if (!myId) return;
    setBusy(true);
    try {
      if (relation.following || relation.requested) await unfollow(myId, user.id);
      else await follow(myId, user.id);
      await reload();
    } catch {
      Alert.alert(t("userScreen.actionFailed"), t("reviewThread.tryAgain"));
    } finally {
      setBusy(false);
    }
  }

  function openMenu() {
    const toggleBlock = () => {
      if (!myId) return;
      if (relation.blocked) {
        markUnblocked(user.id);
        unblockUser(myId, user.id).then(reload);
        return;
      }
      Alert.alert(t("userScreen.blockTitle", { name }), t("userScreen.blockBody"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("userScreen.block"),
          style: "destructive",
          onPress: () => {
            markBlocked(user.id);
            blockUser(myId, user.id).then(reload);
          },
        },
      ]);
    };
    const toggleMute = () => {
      if (!myId) return;
      if (relation.muted) {
        unmuteUser(myId, user.id).then(reload);
        return;
      }
      Alert.alert(t("userScreen.muteTitle", { name }), t("userScreen.muteBody", { name }), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("userScreen.mute"), onPress: () => muteUser(myId, user.id).then(reload) },
      ]);
    };
    Alert.alert(name, undefined, [
      { text: t("share.action"), onPress: () => shareLink("user", user.username, t("share.profileText", { name })) },
      ...(relation.blocked
        ? []
        : [{ text: relation.muted ? t("userScreen.unmute") : t("userScreen.mute"), onPress: toggleMute }]),
      {
        text: relation.blocked ? t("userScreen.unblock") : t("userScreen.block"),
        style: "destructive",
        onPress: toggleBlock,
      },
      // Sistem uyarısı tamamen kapanmadan pencere açılırsa iOS'ta dokunulamaz kalıyor.
      { text: t("reviewThread.report"), onPress: () => setTimeout(() => setReportOpen(true), 350) },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  }

  const doneByType = DONE_TYPES.map((ty) => ({
    ty,
    n: stats.filter((r) => r.type === ty && r.status === "completed").reduce((s, r) => s + r.items, 0),
  })).filter((x) => x.n > 0);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="user"
        targetId={user.id}
        title={t("userScreen.reportTitle", { name })}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <SeasonCard season={season}>
          <View style={styles.identity}>
            <PersonAvatar name={name} photoUrl={user.avatarUrl} size={84} />
            <View style={styles.flex}>
              <Text style={styles.name}>{name}</Text>
              {user.isSupporter ? <SupporterBadge emoji={season ? SEASONS[season].emojis[0] : undefined} /> : null}
              <Text style={styles.muted}>@{user.username}</Text>
              <Text style={styles.counts}>
                <Text style={styles.countValue}>{counts.followers}</Text>{" "}
                {t("userScreen.followers", { count: counts.followers })} ·{" "}
                <Text style={styles.countValue}>{counts.following}</Text> {t("userScreen.following")}
              </Text>
            </View>
            <Pressable onPress={openMenu} hitSlop={10}>
              <Text style={styles.menu}>•••</Text>
            </Pressable>
          </View>
        </SeasonCard>

        {relation.muted && !relation.blocked ? <Text style={styles.mutedNote}>{t("userScreen.mutedNote")}</Text> : null}
        {relation.blocked ? (
          <Text style={styles.blockedNote}>{t("userScreen.blockedNote")}</Text>
        ) : (
          <View style={styles.actions}>
            <Pressable
              onPress={toggleFollow}
              disabled={busy}
              style={[styles.followButton, (relation.following || relation.requested) && styles.followingButton]}
            >
              {busy ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <Text style={styles.followText}>
                  {relation.following
                    ? t("userScreen.followingBtn")
                    : relation.requested
                      ? t("userScreen.requested")
                      : user.isPrivate
                        ? t("userScreen.requestFollow")
                        : t("userScreen.follow")}
                </Text>
              )}
            </Pressable>
            {relation.following && current.data.followsMe ? (
              <Pressable
                onPress={async () => {
                  setBusy(true);
                  await openChatWith(user.id);
                  setBusy(false);
                }}
                disabled={busy}
                accessibilityRole="button"
                style={styles.followButton}
              >
                <Text style={styles.followText}>{t("userScreen.message")}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {locked && !relation.blocked ? (
          <View style={styles.lockedCard}>
            <Ionicons name="lock-closed-outline" size={26} color={colors.textMuted} />
            <Text style={styles.lockedTitle}>{t("userScreen.privateTitle")}</Text>
            <Text style={styles.lockedBody}>{t("userScreen.privateBody")}</Text>
          </View>
        ) : null}

        {!hidden && doneByType.length > 0 ? (
          <View style={styles.stats}>
            {doneByType.map(({ ty, n }) => (
              <View key={ty} style={styles.stat}>
                <Text style={styles.statValue}>{n}</Text>
                <Text style={styles.muted}>{t(nounKey[ty], { count: n })}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {!hidden ? <BadgesSection userId={user.id} supporter={user.isSupporter} /> : null}

        {!hidden ? <UserLibraryShelves userId={user.id} name={user.displayName ?? user.username} /> : null}

        {!hidden ? <UserCreations userId={user.id} title={t("userScreen.creations")} /> : null}

        {!hidden ? <ListsShelf userId={user.id} title={t("userScreen.lists")} /> : null}

        {!hidden && activity.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>{t("userScreen.recent")}</Text>
            {activity.map((a, i) => (
              <Link key={`${a.media.id}-${i}`} href={{ pathname: "/media/[id]", params: { id: a.media.id } }} asChild>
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
                      <Text style={styles.muted} numberOfLines={2}>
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 48 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  identity: { flexDirection: "row", alignItems: "center", gap: 16 },
  name: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  muted: { color: colors.textMuted, fontSize: 13 },
  counts: { color: colors.textMuted, fontSize: 13, marginTop: 6 },
  countValue: { color: colors.text, fontWeight: "800" },
  menu: { color: colors.textMuted, fontSize: 18, fontFamily: fonts.display },
  actions: { flexDirection: "row", gap: 10, marginTop: 18 },
  followButton: {
    flex: 1,
    backgroundColor: colors.accentFill,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  lockedCard: {
    alignItems: "center",
    gap: 6,
    padding: 24,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  lockedTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  lockedBody: { color: colors.textMuted, fontSize: 13, textAlign: "center", lineHeight: 18 },
  followingButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  followText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  blockedNote: { color: colors.danger, fontSize: 14, marginTop: 18 },
  mutedNote: { color: colors.textMuted, fontSize: 13, marginTop: 14 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 18 },
  stat: { backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, minWidth: 80 },
  statValue: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  sectionTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 26, marginBottom: 8 },
  activity: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  thumb: { width: 36, height: 54, borderRadius: 4, backgroundColor: colors.surface },
  activityTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  time: { color: colors.textMuted, fontSize: 12 },
});
