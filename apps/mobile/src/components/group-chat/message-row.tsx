import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Text, View } from "react-native";

import { ChatGifView } from "@/components/chat-gif";
import { DeletedMessage } from "@/components/deleted-message";
import { MemeView } from "@/components/meme-view";
import { MessageReactions } from "@/components/message-reactions";
import { PersonAvatar } from "@/components/people-row";
import { PosterImage } from "@/components/poster-image";
import { PollCard } from "@/components/poll-card";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import type { GroupMember, GroupMessage } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import type { MessageReaction } from "@/lib/message-reactions";
import type { PollOption } from "@/lib/polls";
import { timeAgoTr } from "@/lib/reviews";

import { ChatPostCard } from "./post-card";
import { SeenLabel } from "./seen-label";
import { styles } from "./styles";

export function GroupMessageRow({
  item,
  prevSenderId,
  isLastMine,
  myId,
  members,
  revealed,
  setRevealed,
  seen,
  onDelete,
  onReport,
  reactions,
  onReactions,
  onPlan,
  quote,
}: {
  item: GroupMessage;
  prevSenderId: string | undefined;
  isLastMine: boolean;
  myId: string | undefined;
  members: Map<string, GroupMember>;
  revealed: Set<string>;
  setRevealed: Dispatch<SetStateAction<Set<string>>>;
  seen: Map<string, string>;
  /** Kendi mesajına basılı tutunca. */
  onDelete: (m: GroupMessage) => void;
  /** Başkasının mesajına basılı tutunca. */
  onReport: (m: GroupMessage) => void;
  reactions: MessageReaction[];
  /** Balonun altındaki tepkilere dokununca. */
  onReactions: () => void;
  /** Biten anketin kazananı için etkinlik aç. */
  onPlan: (o: PollOption) => void;
  /** Yanıtladığı mesajın alıntısı. */
  quote?: ReactNode;
}) {
  const mine = item.senderId === myId;
  const sender = members.get(item.senderId);
  const senderName = sender ? (sender.displayName ?? sender.username) : t("groupChat.formerMember");
  // Aynı kişinin art arda mesajlarında ad ve fotoğraf bir kez.
  const showSender = !mine && prevSenderId !== item.senderId;
  // Spoiler herkes için (gönderen dahil) kapalı başlar; dokununca açılır / kapanır.
  const hidden = item.hasSpoiler && !revealed.has(item.id);
  const gone = item.deleted || item.reported;
  const poll = item.post?.type === "poll" ? item.post : null;
  return (
    <View style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
      {!mine ? (
        <View style={styles.avatarSlot}>
          {showSender ? <PersonAvatar name={senderName} photoUrl={sender?.avatarUrl ?? null} size={28} /> : null}
        </View>
      ) : null}
      <View style={styles.bubbleCol}>
        {showSender ? <Text style={styles.sender}>{senderName}</Text> : null}
        <Pressable
          disabled={!item.hasSpoiler && gone}
          onLongPress={gone ? undefined : () => (mine ? onDelete : onReport)(item)}
          delayLongPress={350}
          // Yalnızca spoiler gizliyken tek düğme ("göster"); açıkken içindeki bağlantılar tek tek okunur.
          accessible={item.hasSpoiler && hidden}
          onPress={() =>
            item.hasSpoiler &&
            setRevealed((prev) => {
              const next = new Set(prev);
              if (next.has(item.id)) next.delete(item.id);
              else next.add(item.id);
              return next;
            })
          }
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleOther,
            item.hasSpoiler && styles.bubbleSpoiler,
          ]}
        >
          {gone ? null : quote}
          {gone ? <DeletedMessage reported={item.reported} byAdmin={item.removedByAdmin} /> : null}
          {item.hasSpoiler ? (
            <View style={styles.spoilerRow}>
              <Ionicons name={hidden ? "eye-off" : "eye"} size={14} color={colors.text} />
              <Text style={styles.spoilerLabel}>
                {hidden ? t("groupChat.spoilerShow") : t("groupChat.spoilerHide")}
              </Text>
            </View>
          ) : null}
          {!hidden && item.media ? (
            <Link
              href={{
                pathname: "/media/[id]",
                params: { id: item.media.id },
              }}
              asChild
            >
              <Pressable>
                <View style={styles.mediaCard}>
                  {item.media.posterUrl ? (
                    <PosterImage
                      source={item.media.posterUrl}
                      title={item.media.title}
                      type={item.media.type}
                      style={styles.mediaPoster}
                      contentFit="cover"
                    />
                  ) : null}
                  <View style={styles.mediaCardText}>
                    <Text style={styles.mediaCardTitle} numberOfLines={2}>
                      {item.media.title}
                    </Text>
                    <Text style={styles.mediaCardMeta}>
                      {mediaTypeLabels()[item.media.type]}
                      {item.media.year ? ` · ${item.media.year}` : ""}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </Link>
          ) : null}
          {!hidden && item.meme ? (
            <View style={styles.memeBubble}>
              <MemeView meme={item.meme} radius={10} />
            </View>
          ) : null}
          {!hidden && poll ? <PollCard pollId={poll.id} onPlan={onPlan} /> : null}
          {!hidden && item.post && !poll ? <ChatPostCard post={item.post} /> : null}
          {!hidden && item.gif ? <ChatGifView gif={item.gif} /> : null}
          {/* Anketin sorusu kartta; mesaj metni eski sürümler için. */}
          {hidden || poll || gone || !item.body ? null : <Text style={styles.bubbleText}>{item.body}</Text>}
          <Text style={styles.bubbleTime}>{timeAgoTr(item.createdAt)}</Text>
        </Pressable>
        {gone ? null : <MessageReactions reactions={reactions} myId={myId} right={mine} onPress={onReactions} />}
        {mine && isLastMine ? <SeenLabel seen={seen} at={item.createdAt} others={members.size - 1} /> : null}
      </View>
    </View>
  );
}
