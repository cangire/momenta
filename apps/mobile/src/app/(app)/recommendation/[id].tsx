import Ionicons from "@expo/vector-icons/Ionicons";
import { threadTitle, type ChatGif, type ChatMessage, type RecommendationThread } from "@momenta/shared";
import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { draftKey, useDraft } from "@/lib/drafts";
import { Pressable } from "@/components/pressable";
import { formatDate, formatTime, t } from "@/lib/i18n";
import { RecommendationCard } from "@/components/recommendation-card";
import { ChatGifView } from "@/components/chat-gif";
import { ChatPostCard } from "@/components/group-chat/post-card";
import { deleteMessageAction, replyAction, useConfirmMenu } from "@/components/confirm-menu";
import { DeletedMessage } from "@/components/deleted-message";
import { MessageReactions } from "@/components/message-reactions";
import { MemePicker } from "@/components/meme-picker";
import { klipyCustomerId, klipyShared } from "@/lib/klipy";
import { MemeView } from "@/components/meme-view";
import { PollCard } from "@/components/poll-card";
import { PollSheet } from "@/components/poll-sheet";
import { ReactionSheet } from "@/components/reaction-sheet";
import { ReportSheet } from "@/components/report-sheet";
import { isMessagingRestricted } from "@/lib/message-reports";
import { MessageQuote, ReplyQuote } from "@/components/reply-quote";
import { ScrollButton } from "@/components/scroll-button";
import { useMessageReactions } from "@/lib/use-message-reactions";
import { useStickToEnd } from "@/lib/use-stick-to-end";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import {
  asDeleted,
  asReported,
  buildTimeline,
  currentTopic,
  isPlainChat,
  mergeMessages,
  unreadOf,
  type TimelineItem,
} from "@/lib/conversations";
import { logError } from "@/lib/report-error";
import { timeAgoTr } from "@/lib/reviews";
import {
  deleteMessage,
  getHideReadReceipts,
  getMessages,
  getThreads,
  markThreadsRead,
  sendMessage,
  subscribeConversation,
  type ReplyRef,
} from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";

/**
 * Bir kişiyle olan sohbet: aranızdaki bütün öneriler ve mesajlar tek zaman çizgisinde; öneri olmadan da yazılır. Adres hâlâ bir öneriye ait
 * (bildirimler ve eski bağlantılar çalışsın); o önerinin karşı tarafıyla olan sohbet açılır.
 */
export default function RecommendationChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const { refresh: refreshUnread } = useUnread();
  // undefined: yükleniyor, null: bulunamadı.
  const [threads, setThreads] = useState<RecommendationThread[] | null | undefined>(undefined);
  /** Yanıtlanan öneri ya da mesaj; seçilmediyse mesaj sohbetin son konusuna yazılır. */
  const [reply, setReply] = useState<ReplyRef | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { openItems, openMessage, openWho, menu } = useConfirmMenu();
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const stick = useStickToEnd(messages.at(-1)?.id);
  // Kendi son mesajın: altında "Görüldü" / "Gönderildi" yazar.
  const lastMineId = messages.findLast((m) => m.senderId === myId && !m.deleted)?.id;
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
    let ids = new Set<string>();
    let unsubscribe: (() => void) | null = null;
    // Okundu yazıldıktan sonra rozetler güncellensin.
    const read = (recIds: string[]) => Promise.resolve(markThreadsRead(myId, recIds)).then(refreshUnread);

    const load = async (first: boolean) => {
      const all = await getThreads(myId, { cleared: true });
      const opened = all.find((x) => x.id === id);
      if (cancelled) return;
      if (!opened) {
        setThreads((prev) => prev ?? null);
        return;
      }
      const mine = all.filter((x) => x.other.id === opened.other.id);
      ids = new Set(mine.map((x) => x.id));
      // Mesajlar yüklenirken gelenler de kaçmasın diye önce dinlemeye başla.
      unsubscribe ??= subscribeConversation(myId, opened.other.id, {
        message: (m) => {
          if (!ids.has(m.recommendationId)) return;
          setMessages((prev) => mergeMessages(prev, [m]));
          if (m.senderId !== myId) read([m.recommendationId]);
        },
        // Karşı taraf okuyunca "Görüldü" anında görünsün; mesajını silince içeriği anında kalksın.
        update: (m) =>
          setMessages((prev) =>
            prev.map((x) =>
              x.id !== m.id ? x : m.deleted ? asDeleted(x) : { ...x, readAt: m.readAt, seenAt: m.seenAt },
            ),
          ),
        recommendation: () => void load(false).catch(() => {}),
      });
      const loaded = await getMessages([...ids]);
      if (cancelled) return;
      setThreads(mine);
      setMessages((prev) => mergeMessages(loaded, prev));
      // Eski bir önerinin bağlantısından gelindiyse yanıt o öneriye yazılsın.
      if (first && !isPlainChat(opened) && currentTopic(buildTimeline(mine, loaded)) !== id) setReply({ kind: "rec", id });
      read(mine.filter((x) => x.id === id || unreadOf(x) > 0).map((x) => x.id));
    };
    load(true).catch(() => !cancelled && setThreads((prev) => prev ?? null));

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [id, myId, refreshUnread]);

  // Taslak kişiye bağlı: aynı kişiyle sohbet farklı önerilerin adresinden açılabiliyor.
  const otherId = threads?.[0]?.other.id;
  useDraft(myId && otherId ? draftKey(myId, `chat:${otherId}`) : null, body, setBody);

  const reactions = useMessageReactions({
    group: false,
    ids: (threads ?? []).map((x) => x.id),
    myId,
    nameOf: () => threads?.[0]?.other.displayName ?? threads?.[0]?.other.username ?? "",
    menu: { openItems, openWho },
  });

  const input = useRef<ComponentRef<typeof TextInput>>(null);
  /** Yanıtı seç ve klavyeyi aç; menüden geliyorsa önce menü kapansın. */
  const replyTo = (ref: ReplyRef, wait = 0) => {
    setReply(ref);
    setTimeout(() => input.current?.focus(), wait);
  };

  const timeline = buildTimeline(threads ?? [], messages);
  const byId = new Map(messages.map((m) => [m.id, m]));
  const replied = reply?.kind === "message" ? byId.get(reply.id) : undefined;
  // Mesaja yanıt, o mesajın konusuna yazılır.
  const target = (reply?.kind === "rec" ? reply.id : replied?.recommendationId) ?? currentTopic(timeline) ?? id;
  const goTo = (key: string) => stick.toIndex(timeline.findIndex((x) => x.key === key));

  async function send(attach?: { memeId?: string; gif?: ChatGif; q?: string }) {
    if (!myId || (!body.trim() && !attach?.memeId && !attach?.gif)) return;
    setSending(true);
    setError(null);
    try {
      const m = await sendMessage(myId, target, body, attach, reply);
      if (attach?.gif) {
        klipyShared(
          attach.gif.kind === "sticker" ? "stickers" : "gifs",
          attach.gif.slug,
          klipyCustomerId(myId),
          attach.q,
        );
      }
      setMessages((prev) => mergeMessages(prev, [m]));
      setBody("");
      stick.toEnd();
      setReply(null);
    } catch (e) {
      setError(t(isMessagingRestricted(e) ? "chatReport.restricted" : "recommendationChat.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  const askDelete = (m: ChatMessage) =>
    openMessage(
      t("chatDelete.yourMessage"),
      reactions.pickerFor(m.id),
      replyAction((wait) => replyTo({ kind: "message", id: m.id }, wait)),
      deleteMessageAction(async () => {
        await deleteMessage(m.id);
        setMessages((prev) => prev.map((x) => (x.id === m.id ? asDeleted(x) : x)));
      }),
    );

  const askReport = (m: ChatMessage) =>
    openMessage(
      t("chatReport.message"),
      reactions.pickerFor(m.id),
      replyAction((wait) => replyTo({ kind: "message", id: m.id }, wait)),
      {
        label: t("feedMenu.report"),
        icon: "flag-outline",
        onPress: () => setReporting(m),
      },
    );

  if (threads === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (threads === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("recommendationChat.notFound")}</Text>
      </View>
    );
  }

  const person = threads[0].other;
  const other = person.displayName ?? person.username;
  const nameOf = (m: ChatMessage | undefined) => (m?.senderId === myId ? t("recommendationChat.replyYou") : other);
  const targetThread = threads.find((x) => x.id === target);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {/* Birebir sesli sohbet */}
      <Stack.Screen
        options={{
          headerTitle: other,
          headerRight: () => (
            <Link href={{ pathname: "/voice", params: { kind: "dm", id: person.id, name: other } }} asChild>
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
      >
        <View style={styles.flex}>
          <FlatList
            {...stick.list}
            data={timeline}
            extraData={reactions.all}
            keyExtractor={(x) => x.key}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.first}>{t("recommendationChat.first", { name: other })}</Text>}
            renderItem={({ item: row }) => {
              if (row.kind === "rec") {
                const rec = row.thread;
                return (
                  <RecommendationCard
                    thread={rec}
                    onReply={() => replyTo({ kind: "rec", id: rec.id })}
                    onLongPress={() =>
                      openMessage(threadTitle(rec), reactions.pickerFor(rec.id), replyAction((wait) => replyTo({ kind: "rec", id: rec.id }, wait)))
                    }
                    reactions={
                      <MessageReactions
                        reactions={reactions.of(rec.id)}
                        myId={myId}
                        right={rec.direction === "sent"}
                        onPress={() => reactions.showWho(rec.id)}
                      />
                    }
                  />
                );
              }
              const item = row.message;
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
                    <Pressable
                      // Basılı tut: tepki ver; kendi mesajını sil, karşı tarafınkini şikâyet et. İçindeki metin ve kartlar tek tek okunur.
                      accessible={false}
                      disabled={item.deleted || item.reported}
                      onLongPress={() => (mine ? askDelete : askReport)(item)}
                      delayLongPress={350}
                      style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}
                    >
                      {item.replyTo && !item.deleted && !item.reported ? (
                        <MessageQuote
                          message={byId.get(item.replyTo)}
                          name={nameOf(byId.get(item.replyTo))}
                          onPress={() => goTo(item.replyTo!)}
                        />
                      ) : null}
                      {row.about ? (
                        <ReplyQuote thread={row.about} onPress={() => goTo(`r:${item.recommendationId}`)} />
                      ) : null}
                      {item.deleted || item.reported ? <DeletedMessage reported={item.reported} /> : null}
                      {item.meme ? (
                        <View style={styles.memeBubble}>
                          <MemeView meme={item.meme} radius={10} />
                        </View>
                      ) : null}
                      {item.gif ? <ChatGifView gif={item.gif} /> : null}
                      {item.pollId ? <PollCard pollId={item.pollId} /> : null}
                      {item.post ? <ChatPostCard post={item.post} /> : null}
                      {item.body && !item.pollId && !item.deleted && !item.reported ? (
                        <Text style={styles.bubbleText}>{item.body}</Text>
                      ) : null}
                      <Text style={styles.bubbleTime}>{timeAgoTr(item.createdAt)}</Text>
                    </Pressable>
                  </View>
                  {item.deleted || item.reported ? null : (
                    <MessageReactions
                      reactions={reactions.of(item.id)}
                      myId={myId}
                      right={mine}
                      onPress={() => reactions.showWho(item.id)}
                    />
                  )}
                  {status ? <Text style={styles.status}>{status}</Text> : null}
                </View>
              );
            }}
          />
          <ScrollButton
            to="down"
            visible={stick.away}
            onPress={stick.toEnd}
            label={stick.fresh ? t("common.newMessage") : undefined}
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {reply?.kind === "message" && replied ? (
          <View style={styles.replying}>
            <MessageQuote message={replied} name={nameOf(replied)} onCancel={() => setReply(null)} />
          </View>
        ) : null}
        {reply?.kind === "rec" && targetThread ? (
          <View style={styles.replying}>
            <ReplyQuote thread={targetThread} onCancel={() => setReply(null)} />
          </View>
        ) : null}
        <View style={styles.composer}>
          <Pressable
            onPress={() => setPicking(true)}
            style={styles.gifBtn}
            hitSlop={6}
            accessibilityLabel={t("recommendationChat.sendGif")}
          >
            <Text style={styles.gifText}>GIF</Text>
          </Pressable>
          <Pressable
            onPress={() => setPolling(true)}
            style={styles.pollBtn}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t("poll.new")}
          >
            <Ionicons name="podium-outline" size={20} color={colors.textMuted} />
          </Pressable>
          <TextInput
            ref={input}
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
      {menu}
      <ReactionSheet {...reactions.sheet} />
      <ReportSheet
        visible={!!reporting}
        onClose={() => setReporting(null)}
        targetType="message"
        targetId={reporting?.id ?? ""}
        title={t("chatReport.title")}
        note={t("chatReport.note")}
        onSent={(mid) => setMessages((prev) => prev.map((x) => (x.id === mid ? asReported(x) : x)))}
        person={{ id: person.id, name: other }}
        onBlocked={() => router.dismissTo("/inbox")}
      />
      <MemePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(memeId) => send({ memeId })}
        onPickGif={(gif, q) => send({ gif, q })}
        mediaId={targetThread?.media?.id}
        mediaTitle={targetThread?.media?.title}
      />
      {polling ? (
        <PollSheet
          recommendationId={target}
          onClose={() => setPolling(false)}
          onCreated={() => {
            setPolling(false);
            setReply(null);
            // Canlı bağlantı kopuksa da anket hemen görünsün.
            getMessages(threads.map((x) => x.id))
              .then((loaded) => setMessages((prev) => mergeMessages(loaded, prev)))
              .catch((e) => logError(e, "recommendationChat.load"));
          }}
        />
      ) : null}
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
  list: { padding: 16, paddingTop: HEADER_SPACE, gap: 6 },
  muted: { color: colors.textMuted, fontSize: 12 },
  first: { color: colors.textMuted, fontSize: 14, textAlign: "center", marginTop: 24 },
  replying: { paddingHorizontal: 12, paddingTop: 8 },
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
  pollBtn: { width: 32, height: 38, alignItems: "center", justifyContent: "center" },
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
