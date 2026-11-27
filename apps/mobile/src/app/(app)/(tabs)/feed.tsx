import Ionicons from "@expo/vector-icons/Ionicons";
import { libraryStatusLabel, type FeedItem, type UserSummary } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { TextField } from "@/components/form";
import { PersonAvatar } from "@/components/people-row";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { getFeed, searchUsers, unreadCount } from "@/lib/social";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";

export default function FeedScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [more, setMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 300);
  const [users, setUsers] = useState<{ q: string; list: UserSummary[] } | null>(null);

  const load = useCallback(async () => {
    if (!myId) return;
    const [items, n] = await Promise.all([getFeed(), unreadCount(myId)]);
    setFeed(items);
    setMore(items.length === 30);
    setUnread(n);
  }, [myId]);

  // Sekmeye dönünce yenile (yeni takip, okunan öneriler).
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (myId) {
        Promise.all([getFeed(), unreadCount(myId)])
          .then(([items, n]) => {
            if (cancelled) return;
            setFeed(items);
            setMore(items.length === 30);
            setUnread(n);
          })
          .catch(() => !cancelled && setFeed([]));
      }
      return () => {
        cancelled = true;
      };
    }, [myId]),
  );

  useEffect(() => {
    if (!myId || q.length < 2) return;
    let cancelled = false;
    searchUsers(q, myId).then((list) => !cancelled && setUsers({ q, list }));
    return () => {
      cancelled = true;
    };
  }, [q, myId]);

  async function loadMore() {
    if (!feed || !more || feed.length === 0) return;
    const older = await getFeed(feed[feed.length - 1].at);
    setFeed([...feed, ...older]);
    setMore(older.length === 30);
  }

  const searching = q.length >= 2;
  const userResults = searching && users?.q === q ? users.list : null;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.heading}>Akış</Text>
        <Link href="/inbox" asChild>
          <Pressable style={styles.inbox} hitSlop={8}>
            <Ionicons name="mail-outline" size={24} color={colors.text} />
            {unread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
              </View>
            ) : null}
          </Pressable>
        </Link>
      </View>
      {/* Öneriler kutusuna belirgin giriş (yalnızca simge yeterince fark edilmiyordu). */}
      <Link href="/inbox" asChild>
        <Pressable style={({ pressed }) => [styles.inboxRow, pressed && { opacity: 0.7 }]}>
          <Ionicons name="paper-plane-outline" size={18} color={colors.accent} />
          <Text style={styles.inboxRowText}>Öneriler ve sohbetler</Text>
          {unread > 0 ? (
            <View style={styles.inboxRowBadge}>
              <Text style={styles.badgeText}>{unread} yeni</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </Link>
      <View style={styles.searchBox}>
        <TextField
          placeholder="Arkadaşlarını bul (kullanıcı adı)…"
          value={query}
          onChangeText={setQuery}
          clearButtonMode="while-editing"
        />
      </View>

      {searching ? (
        <FlatList
          data={userResults ?? []}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            userResults === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>Bu adla kullanıcı bulunamadı.</Text>
            )
          }
          renderItem={({ item }) => <UserRow user={item} />}
        />
      ) : (
        <FlatList
          data={feed ?? []}
          keyExtractor={(f, i) => `${f.kind}-${f.user.id}-${f.media.id}-${i}`}
          contentContainerStyle={styles.list}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.accent}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
          ListEmptyComponent={
            feed === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>
                Akışın boş. Yukarıdan arkadaşlarını bulup takip et; izledikleri, oynadıkları, okudukları ve yorumları
                burada görünür.
              </Text>
            )
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => <FeedCard item={item} />}
        />
      )}
    </SafeAreaView>
  );
}

function FeedCard({ item }: { item: FeedItem }) {
  const [revealed, setRevealed] = useState(false);
  const name = item.user.displayName ?? item.user.username;
  const action =
    item.kind === "review"
      ? "yorum yaptı"
      : `${libraryStatusLabel(item.media.type, item.status!).toLocaleLowerCase("tr")} olarak işaretledi`;
  return (
    <View style={styles.card}>
      <Link href={{ pathname: "/user/[username]", params: { username: item.user.username } }} asChild>
        <Pressable style={styles.cardHeader}>
          <PersonAvatar name={name} photoUrl={item.user.avatarUrl} size={32} />
          <Text style={styles.cardText} numberOfLines={2}>
            <Text style={styles.bold}>{name}</Text> {action}
          </Text>
          <Text style={styles.time}>{timeAgoTr(item.at)}</Text>
        </Pressable>
      </Link>
      <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
        <Pressable style={({ pressed }) => [styles.media, pressed && { opacity: 0.7 }]}>
          {item.media.posterUrl ? (
            <Image source={item.media.posterUrl} style={styles.poster} contentFit="cover" />
          ) : (
            <View style={styles.poster} />
          )}
          <View style={styles.flex}>
            <Text style={styles.mediaTitle} numberOfLines={2}>
              {item.media.title}
            </Text>
            {item.rating ? <Text style={styles.rating}>★ {item.rating}/10</Text> : null}
            {item.body ? (
              item.hasSpoiler && !revealed ? (
                <Pressable onPress={() => setRevealed(true)}>
                  <Text style={styles.spoiler}>⚠︎ Spoiler — göstermek için dokun</Text>
                </Pressable>
              ) : (
                <Text style={styles.body} numberOfLines={4}>
                  {item.body}
                </Text>
              )
            ) : null}
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  heading: { color: colors.text, fontSize: 28, fontWeight: "800", marginTop: 8 },
  inbox: { marginTop: 8, padding: 4 },
  badge: {
    position: "absolute",
    top: -2,
    right: -4,
    backgroundColor: colors.danger,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
  inboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    marginTop: 12,
    padding: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
  inboxRowText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
  inboxRowBadge: { backgroundColor: colors.danger, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  searchBox: { paddingHorizontal: 20, marginTop: 12 },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
  separator: { height: 1, backgroundColor: colors.border },
  card: { paddingVertical: 14, gap: 10 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardText: { flex: 1, color: colors.textSoft, fontSize: 14 },
  bold: { color: colors.text, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  media: { flexDirection: "row", gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 },
  poster: { width: 54, height: 80, borderRadius: 6, backgroundColor: colors.border },
  flex: { flex: 1, gap: 4 },
  mediaTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  rating: { color: "#FBBF24", fontSize: 13, fontWeight: "700" },
  body: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  spoiler: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
});
