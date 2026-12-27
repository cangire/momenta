import { threadPoster, threadTitle } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import type { Conversation } from "@/lib/conversations";
import { t } from "@/lib/i18n";
import { timeAgoTr } from "@/lib/reviews";
import { POST_BODY } from "@/lib/social";

/** Mesajlar listesinde bir kişiyle sohbet: son hareket, okunmamış sayısı; basılı tutunca menü. */
export function ConversationRow({
  conversation: c,
  onLongPress,
}: {
  conversation: Conversation;
  onLongPress: () => void;
}) {
  const name = c.other.displayName ?? c.other.username;
  // Son hareket: mesajsa metni, öneriyse ne önerildiği.
  const last = c.threads[0];
  const poster = threadPoster(last);
  const preview = last.lastMessage
    ? `${last.lastMessage.fromMe ? t("inbox.me") : ""}${last.lastMessage.deleted ? t("chatDelete.deleted") : last.lastMessage.reported ? t("chatReport.reported") : last.lastMessage.body === POST_BODY ? t("groupsList.shared") : last.lastMessage.body || "🎞️ GIF"}`
    : `${t(last.direction === "received" ? "inbox.recommendedToYou" : "inbox.youRecommended")}: ${threadTitle(last)}`;
  return (
    <Link href={{ pathname: "/recommendation/[id]", params: { id: last.id } }} asChild>
      <Pressable onLongPress={onLongPress} delayLongPress={350} style={({ pressed }) => pressed && { opacity: 0.6 }}>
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
  flex: { flex: 1, gap: 2 },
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
