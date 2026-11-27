import { MEDIA_TYPE_LABELS_TR, type Recommendation } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { deleteRecommendation, getInbox, markAllRead } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

/** Gelen öneriler. Açılınca hepsi okundu sayılır; yeni olanlar vurgulu gösterilir. */
export default function InboxScreen() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [items, setItems] = useState<Recommendation[] | null>(null);

  useEffect(() => {
    if (!myId) return;
    let cancelled = false;
    getInbox(myId)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        markAllRead(myId);
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [myId]);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={items ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          items === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Henüz öneri yok. Arkadaşların sana bir şey önerdiğinde burada görünecek.</Text>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => {
          const from = item.from.displayName ?? item.from.username;
          return (
            <View style={[styles.card, !item.readAt && styles.unread]}>
              <View style={styles.header}>
                <PersonAvatar name={from} photoUrl={item.from.avatarUrl} size={28} />
                <Text style={styles.text} numberOfLines={1}>
                  <Text style={styles.bold}>{from}</Text> sana önerdi
                </Text>
                <Text style={styles.time}>{timeAgoTr(item.createdAt)}</Text>
              </View>
              <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
                <Pressable style={({ pressed }) => [styles.media, pressed && { opacity: 0.7 }]}>
                  {item.media.posterUrl ? (
                    <Image source={item.media.posterUrl} style={styles.poster} contentFit="cover" />
                  ) : (
                    <View style={styles.poster} />
                  )}
                  <View style={styles.flex}>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.media.title}
                    </Text>
                    <Text style={styles.time}>
                      {[MEDIA_TYPE_LABELS_TR[item.media.type], item.media.year].filter(Boolean).join(" · ")}
                    </Text>
                    {item.note ? <Text style={styles.note}>“{item.note}”</Text> : null}
                  </View>
                </Pressable>
              </Link>
              <Pressable
                onPress={async () => {
                  await deleteRecommendation(item.id);
                  setItems((list) => (list ?? []).filter((r) => r.id !== item.id));
                }}
                hitSlop={6}
              >
                <Text style={styles.remove}>Kaldır</Text>
              </Pressable>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: 100, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
  separator: { height: 1, backgroundColor: colors.border },
  card: { paddingVertical: 14, gap: 10 },
  unread: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { flex: 1, color: colors.textSoft, fontSize: 14 },
  bold: { color: colors.text, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  media: { flexDirection: "row", gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 },
  poster: { width: 54, height: 80, borderRadius: 6, backgroundColor: colors.border },
  flex: { flex: 1, gap: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  note: { color: colors.textSoft, fontSize: 14, fontStyle: "italic" },
  remove: { color: colors.textMuted, fontSize: 12, textAlign: "right" },
});
