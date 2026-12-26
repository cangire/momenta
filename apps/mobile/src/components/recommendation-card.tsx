import Ionicons from "@expo/vector-icons/Ionicons";
import type { RecommendationThread } from "@momenta/shared";
import { Link } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FallbackCover } from "@/components/fallback-cover";
import { ListCover } from "@/components/list-card";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { timeAgoTr } from "@/lib/reviews";

/** Sohbetin içindeki öneri: kim önerdi, içerik ya da liste, not ve "Yanıtla". Basılı tutunca tepki verilir. */
export function RecommendationCard({
  thread,
  onReply,
  onLongPress,
  reactions,
}: {
  thread: RecommendationThread;
  onReply: () => void;
  onLongPress: () => void;
  /** Kartın altındaki tepkiler. */
  reactions?: ReactNode;
}) {
  const mine = thread.direction === "sent";
  const { media, list } = thread;
  const body = (
    <View style={styles.media}>
      {media ? (
        media.posterUrl ? (
          <PosterImage
            source={media.posterUrl}
            title={media.title}
            type={media.type}
            style={styles.poster}
            contentFit="cover"
          />
        ) : (
          <FallbackCover title={media.title} type={media.type} width={48} height={72} />
        )
      ) : (
        <ListCover covers={list?.covers ?? []} size={60} />
      )}
      <View style={styles.flex}>
        <Text style={styles.title} numberOfLines={2}>
          {media?.title ?? list?.title}
        </Text>
        <Text style={styles.muted}>
          {media
            ? [mediaTypeLabels()[media.type], media.year].filter(Boolean).join(" · ")
            : t("inbox.listMeta", { count: list?.count ?? 0 })}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </View>
  );

  return (
    <View style={[styles.wrap, mine && styles.mine]}>
      <Pressable accessible={false} onLongPress={onLongPress} delayLongPress={350} style={styles.card}>
        <Text style={styles.muted}>
          {t(mine ? "inbox.youRecommended" : "inbox.recommendedToYou")} · {timeAgoTr(thread.createdAt)}
        </Text>
        {media ? (
          <Link href={{ pathname: "/media/[id]", params: { id: media.id } }} asChild>
            <Pressable
              onLongPress={onLongPress}
              delayLongPress={350}
              style={({ pressed }) => pressed && { opacity: 0.7 }}
            >
              {body}
            </Pressable>
          </Link>
        ) : list ? (
          <Link href={{ pathname: "/list/[id]", params: { id: list.id } }} asChild>
            <Pressable
              onLongPress={onLongPress}
              delayLongPress={350}
              style={({ pressed }) => pressed && { opacity: 0.7 }}
            >
              {body}
            </Pressable>
          </Link>
        ) : null}
        {thread.note ? <Text style={styles.note}>“{thread.note}”</Text> : null}
        <Pressable onPress={onReply} hitSlop={10} accessibilityRole="button" style={styles.reply}>
          <Ionicons name="arrow-undo-outline" size={14} color={colors.accent} />
          <Text style={styles.replyText}>{t("recommendationChat.reply")}</Text>
        </Pressable>
      </Pressable>
      {reactions}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  wrap: { width: "86%", alignSelf: "flex-start", marginVertical: 8 },
  card: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  mine: { alignSelf: "flex-end" },
  media: { flexDirection: "row", alignItems: "center", gap: 12 },
  poster: { width: 48, height: 72, borderRadius: 6, backgroundColor: colors.border },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 12 },
  note: { color: colors.textSoft, fontSize: 14, fontStyle: "italic" },
  reply: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start" },
  replyText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
});
