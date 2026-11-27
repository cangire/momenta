import { libraryStatusLabel, type MediaType, type UserSummary } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { getLibraryStats, getRecentActivity, type ActivityItem, type LibraryStatRow } from "@/lib/profile";
import { timeAgoTr } from "@/lib/reviews";
import {
  REPORT_REASONS,
  blockUser,
  follow,
  getFollowCounts,
  getRelation,
  getUserByUsername,
  report,
  unblockUser,
  unfollow,
} from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

const DONE_LABEL: Record<MediaType, string> = {
  movie: "film",
  tv: "dizi",
  anime: "anime",
  game: "oyun",
  book: "kitap",
  article: "makale",
};

interface State {
  user: UserSummary;
  counts: { followers: number; following: number };
  relation: { following: boolean; blocked: boolean };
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

  const load = useCallback(async () => {
    if (!myId) return null;
    const user = await getUserByUsername(username);
    if (!user) return null;
    const [counts, relation, stats, activity] = await Promise.all([
      getFollowCounts(user.id),
      getRelation(myId, user.id),
      getLibraryStats(user.id),
      getRecentActivity(user.id, 10),
    ]);
    return { user, counts, relation, stats, activity };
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
        <Text style={styles.muted}>Kullanıcı bulunamadı.</Text>
      </View>
    );
  }

  const { user, counts, relation, stats, activity } = current.data;
  const name = user.displayName ?? user.username;
  const reload = async () => {
    const data = await load();
    setState({ username, data });
  };

  async function toggleFollow() {
    if (!myId) return;
    setBusy(true);
    try {
      if (relation.following) await unfollow(myId, user.id);
      else await follow(myId, user.id);
      await reload();
    } catch {
      Alert.alert("İşlem yapılamadı", "Tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  function askReport() {
    const send = async (reason: string) => {
      if (!myId) return;
      await report(myId, "user", user.id, reason).catch(() => null);
      Alert.alert("Teşekkürler", "Şikayetin incelenecek.");
    };
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: "Neden şikayet ediyorsun?", options: [...REPORT_REASONS, "Vazgeç"], cancelButtonIndex: REPORT_REASONS.length },
        (i) => i < REPORT_REASONS.length && send(REPORT_REASONS[i]),
      );
    } else {
      Alert.alert("Neden şikayet ediyorsun?", undefined, [
        ...REPORT_REASONS.slice(0, 2).map((r) => ({ text: r, onPress: () => send(r) })),
        { text: "Vazgeç", style: "cancel" as const },
      ]);
    }
  }

  function openMenu() {
    const toggleBlock = () => {
      if (!myId) return;
      if (relation.blocked) {
        unblockUser(myId, user.id).then(reload);
        return;
      }
      Alert.alert(
        `${name} engellensin mi?`,
        "Birbirinizi takip edemez, öneri gönderemez ve yorumlarınızı görmezsiniz.",
        [
          { text: "Vazgeç", style: "cancel" },
          { text: "Engelle", style: "destructive", onPress: () => blockUser(myId, user.id).then(reload) },
        ],
      );
    };
    Alert.alert(name, undefined, [
      { text: relation.blocked ? "Engeli kaldır" : "Engelle", style: "destructive", onPress: toggleBlock },
      { text: "Şikayet et", onPress: askReport },
      { text: "Vazgeç", style: "cancel" },
    ]);
  }

  const doneByType = (Object.keys(DONE_LABEL) as MediaType[])
    .map((t) => ({
      t,
      n: stats.filter((r) => r.type === t && r.status === "completed").reduce((s, r) => s + r.items, 0),
    }))
    .filter((x) => x.n > 0);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.identity}>
          <PersonAvatar name={name} photoUrl={user.avatarUrl} size={84} />
          <View style={styles.flex}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.muted}>@{user.username}</Text>
            <Text style={styles.counts}>
              <Text style={styles.countValue}>{counts.followers}</Text> takipçi ·{" "}
              <Text style={styles.countValue}>{counts.following}</Text> takip
            </Text>
          </View>
          <Pressable onPress={openMenu} hitSlop={10}>
            <Text style={styles.menu}>•••</Text>
          </Pressable>
        </View>

        {relation.blocked ? (
          <Text style={styles.blockedNote}>Bu kullanıcıyı engelledin.</Text>
        ) : (
          <Pressable
            onPress={toggleFollow}
            disabled={busy}
            style={[styles.followButton, relation.following && styles.followingButton]}
          >
            {busy ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <Text style={styles.followText}>{relation.following ? "Takip ediliyor ✓" : "Takip et"}</Text>
            )}
          </Pressable>
        )}

        {!relation.blocked && doneByType.length > 0 ? (
          <View style={styles.stats}>
            {doneByType.map(({ t, n }) => (
              <View key={t} style={styles.stat}>
                <Text style={styles.statValue}>{n}</Text>
                <Text style={styles.muted}>{DONE_LABEL[t]}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {!relation.blocked && activity.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Son hareketleri</Text>
            {activity.map((a, i) => (
              <Link key={`${a.media.id}-${i}`} href={{ pathname: "/media/[id]", params: { id: a.media.id } }} asChild>
                <Pressable style={({ pressed }) => [styles.activity, pressed && { opacity: 0.6 }]}>
                  {a.media.posterUrl ? (
                    <Image source={a.media.posterUrl} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={styles.thumb} />
                  )}
                  <View style={styles.flex}>
                    <Text style={styles.activityTitle} numberOfLines={1}>
                      {a.media.title}
                    </Text>
                    <Text style={styles.muted} numberOfLines={2}>
                      {a.kind === "review"
                        ? `Yorum: “${a.body}”`
                        : `${libraryStatusLabel(a.media.type, a.status!)}${a.rating ? ` · ★ ${a.rating}/10` : ""}`}
                    </Text>
                  </View>
                  <Text style={styles.time}>{timeAgoTr(a.at)}</Text>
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
  content: { padding: 20, paddingTop: 100, paddingBottom: 48 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  identity: { flexDirection: "row", alignItems: "center", gap: 16 },
  name: { color: colors.text, fontSize: 24, fontWeight: "800" },
  muted: { color: colors.textMuted, fontSize: 13 },
  counts: { color: colors.textMuted, fontSize: 13, marginTop: 6 },
  countValue: { color: colors.text, fontWeight: "800" },
  menu: { color: colors.textMuted, fontSize: 18, fontWeight: "800" },
  followButton: {
    marginTop: 18,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  followingButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  followText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  blockedNote: { color: colors.danger, fontSize: 14, marginTop: 18 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 18 },
  stat: { backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, minWidth: 80 },
  statValue: { color: colors.text, fontSize: 20, fontWeight: "800" },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 26, marginBottom: 8 },
  activity: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  thumb: { width: 36, height: 54, borderRadius: 4, backgroundColor: colors.surface },
  activityTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  time: { color: colors.textMuted, fontSize: 12 },
});
