import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { useUnread } from "@/providers/unread-provider";

/** Ana sayfanın tepesinde: okunmamış gelen öneriler. Hepsi okununca kaybolur. */
export function IncomingRecommendations() {
  const { incoming } = useUnread();
  if (incoming.length === 0) return null;

  return (
    <View style={styles.box}>
      <View style={styles.header}>
        <Ionicons name="paper-plane" size={18} color={colors.accent} />
        <Text style={styles.title}>
          Sana önerildi <Text style={styles.count}>{incoming.length}</Text>
        </Text>
        <Link href="/inbox" asChild>
          <Pressable hitSlop={8}>
            <Text style={styles.all}>Tümü</Text>
          </Pressable>
        </Link>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {incoming.slice(0, 6).map((t) => {
          const name = t.other.displayName ?? t.other.username;
          const newMessage = !!t.recReadAt && t.unread > 0;
          return (
            <Link key={t.id} href={{ pathname: "/recommendation/[id]", params: { id: t.id } }} asChild>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                <View style={styles.card}>
                  {t.media.posterUrl ? (
                    <Image source={t.media.posterUrl} style={styles.poster} contentFit="cover" />
                  ) : (
                    <View style={styles.poster} />
                  )}
                  <View style={styles.info}>
                    <View style={styles.who}>
                      <PersonAvatar name={name} photoUrl={t.other.avatarUrl} size={22} />
                      <Text style={styles.name} numberOfLines={1}>
                        {name}
                      </Text>
                    </View>
                    <Text style={styles.media} numberOfLines={2}>
                      {t.media.title}
                    </Text>
                    <Text style={styles.note} numberOfLines={2}>
                      {newMessage
                        ? `Yeni mesaj: ${t.lastMessage?.body ?? ""}`
                        : t.note
                          ? `“${t.note}”`
                          : "sana önerdi"}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </Link>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: 20,
    marginTop: 18,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    gap: 12,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: "800" },
  count: { color: colors.accent },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  row: { gap: 12 },
  card: { width: 240, flexDirection: "row", gap: 10 },
  poster: { width: 60, height: 90, borderRadius: 8, backgroundColor: colors.border },
  info: { flex: 1, gap: 4 },
  who: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  media: { color: colors.text, fontSize: 15, fontWeight: "800" },
  note: { color: colors.textMuted, fontSize: 12, fontStyle: "italic" },
});
