import Ionicons from "@expo/vector-icons/Ionicons";
import { threadTitle, type FeedItem, type UserSummary } from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { TextField } from "@/components/form";
import { FeedCard } from "@/components/feed-card";
import { UserRow } from "@/components/user-row";
import { colors } from "@/constants/colors";
import { groupFeed, sectionByDay } from "@/lib/feed-groups";
import { getFeed, searchUsers } from "@/lib/social";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";

export default function FeedScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [more, setMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { count: unread, latestUnread, refresh: refreshUnread } = useUnread();
  // Satırda okunmamış en son olay anılır: yeni öneri ya da (gelen/gönderilen öneride) yeni mesaj.
  const latest = latestUnread;
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 300);
  const [users, setUsers] = useState<{ q: string; list: UserSummary[] } | null>(null);
  const [filter, setFilter] = useState<"all" | "reviews" | "ratings">("all");

  const load = useCallback(async () => {
    if (!myId) return;
    const items = await getFeed();
    setFeed(items);
    setMore(items.length === 30);
    refreshUnread();
  }, [myId, refreshUnread]);

  // Sekmeye dönünce yenile (yeni takip, okunan öneriler).
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (myId) {
        getFeed()
          .then((items) => {
            if (cancelled) return;
            setFeed(items);
            setMore(items.length === 30);
          })
          .catch(() => !cancelled && setFeed([]));
        refreshUnread();
      }
      return () => {
        cancelled = true;
      };
    }, [myId, refreshUnread]),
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

  const filtered = (feed ?? []).filter((f: FeedItem) =>
    filter === "reviews" ? f.kind === "review" : filter === "ratings" ? f.rating !== null : true,
  );
  const sections = sectionByDay(groupFeed(filtered));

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
        {/* Yeni öneri/mesaj varken vurgulu: kimden geldiği de yazar. */}
        <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <View style={[styles.inboxRow, unread > 0 && styles.inboxRowOn]}>
            <Ionicons
              name={unread > 0 ? "paper-plane" : "paper-plane-outline"}
              size={18}
              color={unread > 0 ? colors.text : colors.accent}
            />
            <View style={styles.flex}>
              <Text style={styles.inboxRowText}>Öneriler ve sohbetler</Text>
              {latest ? (
                <Text style={styles.inboxRowSub} numberOfLines={1}>
                  {latest.other.displayName ?? latest.other.username}
                  {latest.direction === "received" && !latest.recReadAt
                    ? ` sana “${threadTitle(latest)}” önerdi`
                    : latest.direction === "sent"
                      ? `, önerdiğin “${threadTitle(latest)}” için yazdı`
                      : ` yazdı: “${threadTitle(latest)}”`}
                </Text>
              ) : null}
            </View>
            {unread > 0 ? (
              <View style={styles.inboxRowBadge}>
                <Text style={styles.badgeText}>{unread} yeni</Text>
              </View>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color={unread > 0 ? colors.text : colors.textMuted} />
          </View>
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
        <SectionList
          sections={sections}
          keyExtractor={(g) => g.key}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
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
          ListHeaderComponent={
            (feed ?? []).length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chipScroll}
                contentContainerStyle={styles.chips}
              >
                {(
                  [
                    ["all", "Tümü"],
                    ["reviews", "Yorumlar"],
                    ["ratings", "Puanlar"],
                  ] as const
                ).map(([key, label]) => (
                  <Pressable
                    key={key}
                    onPress={() => setFilter(key)}
                    style={[styles.chip, filter === key && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, filter === key && styles.chipTextOn]}>{label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : undefined
          }
          renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
          renderItem={({ item }) => <FeedCard group={item} />}
          ListEmptyComponent={
            feed === null ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>
                {filter === "all"
                  ? "Akışın boş. Yukarıdan arkadaşlarını bulup takip et; izledikleri, oynadıkları, okudukları, dinledikleri ve yorumları burada görünür."
                  : "Bu filtrede henüz bir şey yok."}
              </Text>
            )
          }
        />
      )}
    </SafeAreaView>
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
  inboxRowOn: { backgroundColor: colors.accent },
  inboxRowText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  inboxRowSub: { color: colors.text, fontSize: 13, opacity: 0.9, marginTop: 2 },
  inboxRowBadge: { backgroundColor: colors.danger, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  searchBox: { paddingHorizontal: 20, marginTop: 12 },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
  day: { color: colors.textMuted, fontSize: 13, fontWeight: "800", letterSpacing: 0.5, marginTop: 14, marginBottom: 8 },
  // Arama kutusundan ayrık ve ortalı dursun.
  chipScroll: { flexGrow: 0, flexShrink: 0, marginTop: 14, marginBottom: 6 },
  chips: { gap: 8, flexGrow: 1, justifyContent: "center" },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: colors.text },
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
