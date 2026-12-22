import { threadPoster, threadTitle, type RecommendationThread } from "@momenta/shared";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { Image } from "expo-image";
import { Link, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { t } from "@/lib/i18n";
import { GroupsList } from "@/components/groups-list";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { groupByPerson, type Conversation } from "@/lib/conversations";
import { timeAgoTr } from "@/lib/reviews";
import { getMyGroups, type GroupSummary } from "@/lib/groups";
import { getThreads } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";

type Tab = "people" | "groups";

/** Mesajlar: kişi başına tek sohbet (gelen ve gönderilen öneriler birlikte) ve grup sohbetleri. */
export default function InboxScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const { refresh: refreshUnread } = useUnread();
  const [threads, setThreads] = useState<RecommendationThread[] | null>(null);
  const { tab: initialTab } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(initialTab === "groups" ? "groups" : "people");
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sohbetten dönünce okunmamışlar güncellensin.
  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      let cancelled = false;
      getMyGroups()
        .then((g) => !cancelled && setGroups(g))
        .catch(() => !cancelled && setGroups([]));
      getThreads(myId)
        .then((t) => {
          if (cancelled) return;
          setThreads(t);
          setError(null);
          refreshUnread();
        })
        .catch((e: { message?: string }) => {
          if (cancelled) return;
          setThreads([]);
          // Sessizce boş göstermek yerine hatayı yaz (sorun ayıklamak için).
          setError(e?.message ?? t("inbox.loadFailed"));
        });
      return () => {
        cancelled = true;
      };
    }, [myId, refreshUnread]),
  );

  const people = groupByPerson(threads ?? []);
  const badge = (tb: Tab) => (tb === "groups" ? (groups ?? []) : people).reduce((n, x) => n + x.unread, 0);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <View style={styles.tabs}>
        {(["people", "groups"] as Tab[]).map((tb) => (
          <Pressable key={tb} onPress={() => setTab(tb)} style={[styles.tab, tab === tb && styles.tabOn]}>
            <Text style={[styles.tabText, tab === tb && styles.tabTextOn]}>
              {tb === "people" ? t("inbox.people") : t("inbox.groups")}
              {badge(tb) > 0 ? ` · ${badge(tb)}` : ""}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === "groups" ? (
        groups === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : (
          <GroupsList groups={groups} />
        )
      ) : (
        <FlatList
          {...listPerfClip}
          data={people}
          keyExtractor={(c) => c.other.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            threads === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : error ? (
              <Text style={styles.error}>{t("inbox.loadFailedWith", { error })}</Text>
            ) : (
              <Text style={styles.empty}>{t("inbox.empty")}</Text>
            )
          }
          renderItem={({ item }) => <PersonRow conversation={item} />}
        />
      )}
    </SafeAreaView>
  );
}

function PersonRow({ conversation: c }: { conversation: Conversation }) {
  const name = c.other.displayName ?? c.other.username;
  // Son hareket: mesajsa metni, öneriyse ne önerildiği.
  const last = c.threads[0];
  const poster = threadPoster(last);
  const preview = last.lastMessage
    ? `${last.lastMessage.fromMe ? t("inbox.me") : ""}${last.lastMessage.body || "🎞️ GIF"}`
    : `${t(last.direction === "received" ? "inbox.recommendedToYou" : "inbox.youRecommended")}: ${threadTitle(last)}`;
  return (
    <Link href={{ pathname: "/recommendation/[id]", params: { id: last.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={styles.row}>
          <PersonAvatar name={name} photoUrl={c.other.avatarUrl} size={52} />
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={1}>
              {name}
            </Text>
            <Text style={[styles.preview, c.unread > 0 && styles.previewUnread]} numberOfLines={2}>
              {preview}
            </Text>
          </View>
          <View style={styles.side}>
            <Text style={styles.time}>{timeAgoTr(c.at)}</Text>
            {c.unread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{c.unread}</Text>
              </View>
            ) : null}
          </View>
          {poster ? (
            <Image
              source={poster}
              recyclingKey={last.id}
              cachePolicy="memory-disk"
              style={styles.poster}
              contentFit="cover"
            />
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingTop: 100 },
  flex: { flex: 1, gap: 2 },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 20, marginBottom: 8 },
  tab: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  tabOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  tabText: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
  error: { color: colors.danger, fontSize: 14, textAlign: "center", marginTop: 30 },
  separator: { height: 1, backgroundColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  poster: { width: 36, height: 54, borderRadius: 6, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  preview: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  previewUnread: { color: colors.text, fontWeight: "700" },
  side: { alignItems: "flex-end", gap: 6 },
  time: { color: colors.textMuted, fontSize: 12 },
  badge: {
    backgroundColor: colors.accentFill,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
});
