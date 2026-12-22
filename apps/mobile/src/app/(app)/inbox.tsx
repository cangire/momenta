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
import { timeAgoTr } from "@/lib/reviews";
import { getMyGroups, type GroupSummary } from "@/lib/groups";
import { getThreads } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";
import { mediaTypeLabels } from "@/lib/labels";

type Tab = "received" | "sent" | "groups";

/** Öneri kutusu: gelen ve gönderilen öneriler, son mesaj ve okunmamışlar. Dokununca sohbet açılır. */
export default function InboxScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const { refresh: refreshUnread } = useUnread();
  const [threads, setThreads] = useState<RecommendationThread[] | null>(null);
  const { tab: initialTab } = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(initialTab === "groups" || initialTab === "sent" ? initialTab : "received");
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

  const unreadOf = (t: RecommendationThread) => t.unread + (t.direction === "received" && !t.recReadAt ? 1 : 0);
  const list = (threads ?? []).filter((t) => t.direction === tab);
  const badge = (d: Tab) =>
    d === "groups"
      ? (groups ?? []).reduce((n, g) => n + g.unread, 0)
      : (threads ?? []).filter((t) => t.direction === d).reduce((n, t) => n + unreadOf(t), 0);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <View style={styles.tabs}>
        {(["received", "sent", "groups"] as Tab[]).map((tb) => (
          <Pressable key={tb} onPress={() => setTab(tb)} style={[styles.tab, tab === tb && styles.tabOn]}>
            <Text style={[styles.tabText, tab === tb && styles.tabTextOn]}>
              {tb === "received" ? t("inbox.received") : tb === "sent" ? t("inbox.sent") : t("inbox.groups")}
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
          data={list}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            threads === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : error ? (
              <Text style={styles.error}>{t("inbox.loadFailedWith", { error })}</Text>
            ) : (
              <Text style={styles.empty}>{tab === "received" ? t("inbox.emptyReceived") : t("inbox.emptySent")}</Text>
            )
          }
          renderItem={({ item }) => {
            const name = item.other.displayName ?? item.other.username;
            const unread = unreadOf(item);
            const preview = item.lastMessage
              ? `${item.lastMessage.fromMe ? t("inbox.me") : ""}${item.lastMessage.body || "🎞️ GIF"}`
              : item.note
                ? `“${item.note}”`
                : item.direction === "received"
                  ? t("inbox.recommendedToYou")
                  : t("inbox.youRecommended");
            return (
              <Link href={{ pathname: "/recommendation/[id]", params: { id: item.id } }} asChild>
                <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                  <View style={styles.row}>
                    <View>
                      {threadPoster(item) ? (
                        <Image
                          source={threadPoster(item)}
                          recyclingKey={item.id}
                          cachePolicy="memory-disk"
                          style={styles.poster}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={styles.poster} />
                      )}
                      <View style={styles.avatarBadge}>
                        <PersonAvatar name={name} photoUrl={item.other.avatarUrl} size={24} />
                      </View>
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.title} numberOfLines={1}>
                        {threadTitle(item)}
                      </Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {name} ·{" "}
                        {item.media
                          ? mediaTypeLabels()[item.media.type]
                          : t("inbox.listMeta", { count: item.list?.count ?? 0 })}
                      </Text>
                      <Text style={[styles.preview, unread > 0 && styles.previewUnread]} numberOfLines={2}>
                        {preview}
                      </Text>
                    </View>
                    <View style={styles.side}>
                      <Text style={styles.time}>{timeAgoTr(item.lastMessage?.at ?? item.createdAt)}</Text>
                      {unread > 0 ? (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{unread}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              </Link>
            );
          }}
        />
      )}
    </SafeAreaView>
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
  poster: { width: 48, height: 72, borderRadius: 6, backgroundColor: colors.surface },
  avatarBadge: {
    position: "absolute",
    right: -8,
    bottom: -6,
    borderWidth: 2,
    borderColor: colors.bg,
    borderRadius: 14,
  },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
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
