import Ionicons from "@expo/vector-icons/Ionicons";
import type { Review, ReviewReply } from "@momenta/shared";
import { Link } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { addReply, deleteReply, listReplies, setReviewLike, timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { tap } from "@/lib/haptics";

/**
 * Yorumun altındaki beğeni ve cevaplar (tek seviye: cevaba cevap yok).
 * Beğeni iyimser güncellenir; cevaplar ilk açılışta yüklenir.
 */
export function ReviewThread({
  review,
  blocked,
  onReportReply,
}: {
  review: Review;
  blocked: Set<string>;
  onReportReply: (reply: ReviewReply) => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [liked, setLiked] = useState(review.likedByMe);
  const [likes, setLikes] = useState(review.likes);
  const [open, setOpen] = useState(false);
  const [replies, setReplies] = useState<ReviewReply[] | null>(null);
  const [replyCount, setReplyCount] = useState(review.replies);
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [sending, setSending] = useState(false);

  async function toggleLike() {
    tap();
    if (!userId) return;
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    try {
      await setReviewLike(userId, review.id, next);
    } catch {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
    }
  }

  async function load() {
    const list = await listReplies(review.id).catch(() => []);
    setReplies(list.filter((r) => !blocked.has(r.author.id)));
    setReplyCount(list.length);
  }

  async function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next && replies === null) await load();
  }

  async function send() {
    if (!userId || !body.trim()) return;
    setSending(true);
    try {
      await addReply(userId, review.id, body, spoiler);
      setBody("");
      setSpoiler(false);
      await load();
    } catch {
      Alert.alert("Gönderilemedi", "Tekrar dene.");
    } finally {
      setSending(false);
    }
  }

  function confirmDelete(reply: ReviewReply) {
    Alert.alert("Cevabı sil", undefined, [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          if (!userId) return;
          await deleteReply(userId, reply.id).catch(() => null);
          await load();
        },
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <Pressable onPress={toggleLike} hitSlop={8} style={styles.action}>
          <Ionicons name={liked ? "heart" : "heart-outline"} size={18} color={liked ? "#F43F5E" : colors.textMuted} />
          {likes > 0 ? <Text style={[styles.actionText, liked && styles.liked]}>{likes}</Text> : null}
        </Pressable>
        <Pressable onPress={toggleOpen} hitSlop={8} style={styles.action}>
          <Ionicons name="chatbubble-outline" size={17} color={colors.textMuted} />
          <Text style={styles.actionText}>
            {replyCount > 0 ? `${replyCount} cevap` : "Cevapla"}
            {open ? " ▴" : ""}
          </Text>
        </Pressable>
      </View>

      {open ? (
        <View style={styles.thread}>
          {replies === null ? <ActivityIndicator color={colors.accent} /> : null}
          {(replies ?? []).map((r) => (
            <ReplyItem
              key={r.id}
              reply={r}
              own={r.author.id === userId}
              onDelete={() => confirmDelete(r)}
              onReport={() => onReportReply(r)}
            />
          ))}
          {userId ? (
            <View style={styles.composer}>
              <TextInput
                style={styles.input}
                placeholder="Cevap yaz…"
                placeholderTextColor={colors.textMuted}
                value={body}
                onChangeText={setBody}
                multiline
                maxLength={2000}
              />
              <View style={styles.composerRow}>
                <Pressable onPress={() => setSpoiler((v) => !v)} hitSlop={6}>
                  <Text style={[styles.spoilerToggle, spoiler && styles.spoilerOn]}>
                    {spoiler ? "✓ Spoiler" : "Spoiler içeriyor"}
                  </Text>
                </Pressable>
                <Pressable onPress={send} disabled={sending || !body.trim()} style={styles.send}>
                  {sending ? (
                    <ActivityIndicator color={colors.text} size="small" />
                  ) : (
                    <Text style={styles.sendText}>Gönder</Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ReplyItem({
  reply,
  own,
  onDelete,
  onReport,
}: {
  reply: ReviewReply;
  own: boolean;
  onDelete: () => void;
  onReport: () => void;
}) {
  const [revealed, setRevealed] = useState(own);
  const name = reply.author.displayName ?? reply.author.username;
  return (
    <View style={styles.reply}>
      <PersonAvatar name={name} photoUrl={reply.author.avatarUrl} size={26} />
      <View style={styles.flex}>
        <Text style={styles.replyMeta}>
          <Link href={{ pathname: "/user/[username]", params: { username: reply.author.username } }}>
            <Text style={styles.replyName}>{name}</Text>
          </Link>
          {"  "}
          {timeAgoTr(reply.createdAt)}
        </Text>
        {reply.hasSpoiler && !revealed ? (
          <Pressable onPress={() => setRevealed(true)}>
            <Text style={styles.spoilerCover}>⚠︎ Spoiler — göstermek için dokun</Text>
          </Pressable>
        ) : (
          <Text style={styles.replyBody}>{reply.body}</Text>
        )}
        <Pressable onPress={own ? onDelete : onReport} hitSlop={6}>
          <Text style={styles.replyAction}>{own ? "Sil" : "Şikayet et"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  flex: { flex: 1 },
  actions: { flexDirection: "row", gap: 18 },
  action: { flexDirection: "row", alignItems: "center", gap: 5 },
  actionText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  liked: { color: "#F43F5E" },
  thread: { gap: 10, borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: 10, marginTop: 2 },
  reply: { flexDirection: "row", gap: 8 },
  replyMeta: { color: colors.textMuted, fontSize: 12 },
  replyName: { color: colors.text, fontWeight: "700", fontSize: 13 },
  replyBody: { color: colors.textSoft, fontSize: 14, lineHeight: 20, marginTop: 2 },
  replyAction: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
  spoilerCover: { color: colors.textMuted, fontSize: 13, fontWeight: "600", marginTop: 2 },
  composer: { gap: 6 },
  input: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.text,
    fontSize: 14,
    padding: 10,
    minHeight: 40,
  },
  composerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  spoilerToggle: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  spoilerOn: { color: colors.accent },
  send: { backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 7 },
  sendText: { color: colors.text, fontSize: 13, fontWeight: "800" },
});
