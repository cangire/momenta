import Ionicons from "@expo/vector-icons/Ionicons";
import type { RecommendationThread } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { unreadOf, useUnread } from "@/providers/unread-provider";

/** Kapalıyken gösterilen satır sayısı; gerisi "N öneri daha" ile açılır. */
const COLLAPSED = 2;
const MAX = 8;

function Row({ t }: { t: RecommendationThread }) {
  const name = t.other.displayName ?? t.other.username;
  const unread = unreadOf(t) > 0;
  const newMessage = !!t.recReadAt && t.unread > 0;
  return (
    <Link href={{ pathname: "/recommendation/[id]", params: { id: t.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={styles.row}>
          {t.media.posterUrl ? (
            <Image source={t.media.posterUrl} style={styles.poster} contentFit="cover" />
          ) : (
            <View style={styles.poster} />
          )}
          <View style={styles.info}>
            <View style={styles.who}>
              <PersonAvatar name={name} photoUrl={t.other.avatarUrl} size={18} />
              <Text style={styles.name} numberOfLines={1}>
                {name} <Text style={styles.time}>· {timeAgoTr(t.lastMessage?.at ?? t.createdAt)}</Text>
              </Text>
            </View>
            <Text style={[styles.media, !unread && styles.mediaRead]} numberOfLines={1}>
              {t.media.title}
            </Text>
            {newMessage || t.note ? (
              <Text style={styles.note} numberOfLines={1}>
                {newMessage ? `Yeni mesaj: ${t.lastMessage?.body ?? ""}` : `“${t.note}”`}
              </Text>
            ) : null}
          </View>
          {unread ? <View style={styles.dot} /> : null}
        </View>
      </Pressable>
    </Link>
  );
}

/**
 * Ana sayfa: son 30 günde sana gelen öneriler, tek kartta. Okunmamışlar üstte ve noktalı.
 * Kalabalıksa ilk ikisi görünür, kart "N öneri daha" ile aşağı uzar.
 */
export function IncomingRecommendations() {
  const { incoming } = useUnread();
  const [open, setOpen] = useState(false);
  if (incoming.length === 0) return null;

  const list = incoming.slice(0, MAX);
  const shown = open ? list : list.slice(0, COLLAPSED);
  const hidden = list.length - shown.length;
  const unreadCount = incoming.filter((t) => unreadOf(t) > 0).length;

  return (
    <View style={[styles.box, unreadCount > 0 && styles.boxUnread]}>
      <View style={styles.header}>
        <Ionicons name="paper-plane" size={17} color={colors.accent} />
        <Text style={styles.title}>Sana önerilenler</Text>
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount} yeni</Text>
          </View>
        ) : null}
        <Link href="/inbox" asChild>
          <Pressable hitSlop={8}>
            <Text style={styles.all}>Tümü</Text>
          </Pressable>
        </Link>
      </View>
      {shown.map((t, i) => (
        <View key={t.id}>
          {i > 0 ? <View style={styles.separator} /> : null}
          <Row t={t} />
        </View>
      ))}
      {hidden > 0 || (open && list.length > COLLAPSED) ? (
        <Pressable onPress={() => setOpen((v) => !v)} hitSlop={6} style={styles.more}>
          <Text style={styles.moreText}>{open ? "Daha az göster" : `${hidden} öneri daha`}</Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: 20,
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  boxUnread: { borderColor: colors.accent },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "800" },
  badge: { backgroundColor: colors.danger, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  poster: { width: 36, height: 54, borderRadius: 5, backgroundColor: colors.border },
  info: { flex: 1, gap: 2 },
  who: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  time: { color: colors.textMuted, fontWeight: "400" },
  media: { color: colors.text, fontSize: 15, fontWeight: "800" },
  mediaRead: { fontWeight: "600", color: colors.textSoft },
  note: { color: colors.textMuted, fontSize: 12, fontStyle: "italic" },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  separator: { height: 1, backgroundColor: colors.border },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingTop: 4 },
  moreText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
});
