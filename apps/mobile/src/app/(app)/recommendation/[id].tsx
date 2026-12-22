import Ionicons from "@expo/vector-icons/Ionicons";
import { type ChatGif, type ChatMessage, type RecommendationThread } from "@momenta/shared";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { formatDate, formatTime, t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { ListCover } from "@/components/list-card";
import { ChatGifView } from "@/components/chat-gif";
import { MemePicker } from "@/components/meme-picker";
import { klipyCustomerId, klipyShared } from "@/lib/klipy";
import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import {
  getHideReadReceipts,
  getMessages,
  getThreads,
  markThreadRead,
  sendMessage,
  subscribeMessages,
} from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";
import { mediaTypeLabels } from "@/lib/labels";

/** Bir önerinin altındaki sohbet: üstte önerilen içerik, altta canlı mesajlar. */
export default function RecommendationChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const { refresh: refreshUnread } = useUnread();
  const [thread, setThread] = useState<RecommendationThread | null | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  // Kendi son mesajın: altında "Görüldü" / "Gönderildi" yazar.
  const lastMineId = messages.findLast((m) => m.senderId === myId)?.id;
  // "Görüldü bilgisi"ni kapatan kişi başkalarınınkini de görmez (karşılıklı).
  const [hideReceipts, setHideReceipts] = useState(false);
  useEffect(() => {
    if (!myId) return;
    let active = true;
    getHideReadReceipts().then((h) => active && setHideReceipts(h));
    return () => {
      active = false;
    };
  }, [myId]);

  useEffect(() => {
    if (!myId) return;
    let cancelled = false;
    Promise.all([getThreads(myId), getMessages(id)])
      .then(([threads, msgs]) => {
        if (cancelled) return;
        setThread(threads.find((t) => t.id === id) ?? null);
        setMessages(msgs);
        // Okundu yazıldıktan sonra rozetler güncellensin.
        Promise.resolve(markThreadRead(myId, id)).then(refreshUnread);
      })
      .catch(() => !cancelled && setThread(null));

    // Karşı tarafın yeni mesajları anında gelsin; kendi gönderdiğimiz zaten listede.
    const unsubscribe = subscribeMessages(
      id,
      (m) => {
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (m.senderId !== myId) Promise.resolve(markThreadRead(myId, id)).then(refreshUnread);
      },
      // Karşı taraf okuyunca "Görüldü" anında görünsün.
      (m) => setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, readAt: m.readAt, seenAt: m.seenAt } : x))),
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id, myId, refreshUnread]);

  async function send(attach?: { memeId?: string; gif?: ChatGif; q?: string }) {
    if (!myId || (!body.trim() && !attach?.memeId && !attach?.gif)) return;
    setSending(true);
    setError(null);
    try {
      const m = await sendMessage(myId, id, body, attach);
      if (attach?.gif) {
        klipyShared(
          attach.gif.kind === "sticker" ? "stickers" : "gifs",
          attach.gif.slug,
          klipyCustomerId(myId),
          attach.q,
        );
      }
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setBody("");
    } catch {
      setError(t("recommendationChat.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  if (thread === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (thread === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("recommendationChat.notFound")}</Text>
      </View>
    );
  }

  const other = thread.other.displayName ?? thread.other.username;

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {/* Birebir sesli sohbet */}
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href={{ pathname: "/voice", params: { kind: "dm", id: thread.other.id, name: other } }} asChild>
              <Pressable hitSlop={8} accessibilityLabel={t("recommendationChat.voiceCall")}>
                <Ionicons name="call-outline" size={22} color={colors.text} />
              </Pressable>
            </Link>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.headerText}>
                {(() => {
                  // Adı kalın yazmak için cümleyi ad yerinde böl.
                  const [before, after] = t(
                    thread.direction === "received" ? "recommendationChat.fromThem" : "recommendationChat.toThem",
                    { name: "\u0000" },
                  ).split("\u0000");
                  return (
                    <>
                      {before}
                      <Text style={styles.bold}>{other}</Text>
                      {after}
                    </>
                  );
                })()}
                {"  "}
                <Text style={styles.muted}>{timeAgoTr(thread.createdAt)}</Text>
              </Text>
              {thread.media ? (
                <Link href={{ pathname: "/media/[id]", params: { id: thread.media.id } }} asChild>
                  <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                    <View style={styles.media}>
                      {thread.media.posterUrl ? (
                        <PosterImage
                          source={thread.media.posterUrl}
                          title={thread.media.title}
                          type={thread.media.type}
                          style={styles.poster}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={styles.poster} />
                      )}
                      <View style={styles.flex}>
                        <Text style={styles.mediaTitle} numberOfLines={2}>
                          {thread.media.title}
                        </Text>
                        <Text style={styles.muted}>
                          {[mediaTypeLabels()[thread.media.type], thread.media.year].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                    </View>
                  </Pressable>
                </Link>
              ) : thread.list ? (
                <Link href={{ pathname: "/list/[id]", params: { id: thread.list.id } }} asChild>
                  <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                    <View style={styles.media}>
                      <ListCover covers={thread.list.covers} size={60} />
                      <View style={styles.flex}>
                        <Text style={styles.mediaTitle} numberOfLines={2}>
                          {thread.list.title}
                        </Text>
                        <Text style={styles.muted}>{t("inbox.listMeta", { count: thread.list.count })}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                    </View>
                  </Pressable>
                </Link>
              ) : null}
              {thread.note ? <Text style={styles.note}>“{thread.note}”</Text> : null}
              {messages.length === 0 ? <Text style={styles.empty}>{t("recommendationChat.empty")}</Text> : null}
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.senderId === myId;
            // Durum yalnızca kendi son mesajının altında: "Görüldü · saat" ya da "Gönderildi".
            const status =
              mine && item.id === lastMineId && !hideReceipts
                ? item.seenAt
                  ? t("recommendationChat.seenAt", { time: clockLabel(item.seenAt) })
                  : t("recommendationChat.sent")
                : null;
            return (
              <View>
                <View style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                    {item.meme ? (
                      <View style={styles.memeBubble}>
                        <MemeView meme={item.meme} radius={10} />
                      </View>
                    ) : null}
                    {item.gif ? <ChatGifView gif={item.gif} /> : null}
                    {item.body ? <Text style={styles.bubbleText}>{item.body}</Text> : null}
                    <Text style={styles.bubbleTime}>{timeAgoTr(item.createdAt)}</Text>
                  </View>
                </View>
                {status ? <Text style={styles.status}>{status}</Text> : null}
              </View>
            );
          }}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.composer}>
          <Pressable
            onPress={() => setPicking(true)}
            style={styles.gifBtn}
            hitSlop={6}
            accessibilityLabel={t("recommendationChat.sendGif")}
          >
            <Text style={styles.gifText}>GIF</Text>
          </Pressable>
          <TextInput
            style={styles.input}
            placeholder={t("recommendationChat.placeholder")}
            placeholderTextColor={colors.textMuted}
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={2000}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.send")}
            onPress={() => send()}
            disabled={sending || !body.trim()}
            style={styles.send}
            hitSlop={6}
          >
            {sending ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Ionicons name="send" size={18} color={colors.text} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <MemePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(memeId) => send({ memeId })}
        onPickGif={(gif, q) => send({ gif, q })}
        mediaId={thread.media?.id}
        mediaTitle={thread.media?.title}
      />
    </SafeAreaView>
  );
}

/** "14:32" (bugünse) ya da "12 Kas 14:32". */
function clockLabel(iso: string): string {
  const d = new Date(iso);
  const time = formatTime(d, { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${formatDate(d, { day: "numeric", month: "short" })} ${time}`;
}

const styles = StyleSheet.create({
  status: { color: colors.textMuted, fontSize: 12, textAlign: "right", marginTop: 2, marginRight: 4 },
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, paddingTop: 100, gap: 6 },
  header: { gap: 10, marginBottom: 12 },
  headerText: { color: colors.textSoft, fontSize: 14 },
  bold: { color: colors.text, fontWeight: "800" },
  muted: { color: colors.textMuted, fontSize: 12 },
  media: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
  },
  poster: { width: 48, height: 72, borderRadius: 6, backgroundColor: colors.border },
  mediaTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  note: { color: colors.textSoft, fontSize: 14, fontStyle: "italic" },
  empty: { color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 8 },
  bubbleRow: { flexDirection: "row" },
  bubbleRowMine: { justifyContent: "flex-end" },
  bubble: { maxWidth: "80%", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMine: { backgroundColor: colors.accentFill, borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: colors.surface, borderBottomLeftRadius: 4 },
  bubbleText: { color: colors.text, fontSize: 15, lineHeight: 20 },
  bubbleTime: { color: colors.text, opacity: 0.7, fontSize: 12, marginTop: 3, textAlign: "right" },
  error: { color: colors.danger, fontSize: 12, paddingHorizontal: 16 },
  gifBtn: {
    height: 36,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  gifText: { color: colors.textMuted, fontSize: 12, fontWeight: "900" },
  memeBubble: { width: 220, marginBottom: 4 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 18,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 9,
    maxHeight: 120,
  },
  send: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.accentFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
