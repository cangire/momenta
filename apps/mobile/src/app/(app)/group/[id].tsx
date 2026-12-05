import Ionicons from "@expo/vector-icons/Ionicons";
import type { ChatGif } from "@momenta/shared";
import {
  Link,
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { logError } from "@/lib/report-error";
import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { GroupEvents } from "@/components/group-events";
import { ChatGifView } from "@/components/chat-gif";
import { MemePicker } from "@/components/meme-picker";
import { klipyCustomerId, klipyShared } from "@/lib/klipy";
import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import {
  getGroupMessages,
  getMembers,
  getMyGroups,
  getGroupSeen,
  markGroupRead,
  removeMember,
  sendGroupMessage,
  subscribeGroup,
  type GroupMember,
  type GroupMessage,
  type GroupSummary,
} from "@/lib/groups";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";
import { mediaTypeLabels } from "@/lib/labels";

/** Grup sohbeti: konu kartı, üyeler, canlı mesajlar; spoiler işaretli mesajlar dokununca açılır. */
export default function GroupChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const { refresh: refreshUnread } = useUnread();
  const navigation = useNavigation();
  const [group, setGroup] = useState<GroupSummary | null | undefined>(
    undefined,
  );
  const [members, setMembers] = useState<Map<string, GroupMember>>(new Map());
  const [seen, setSeen] = useState<Map<string, string>>(new Map());
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<GroupMessage>>(null);

  // Bilgi ekranından dönünce (ad, üyeler değişmiş olabilir) tazele.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getMyGroups(), getMembers(id)])
        .then(([groups, m]) => {
          if (cancelled) return;
          setGroup(groups.find((g) => g.id === id) ?? null);
          setMembers(new Map(m.map((x) => [x.id, x])));
        })
        .catch(() => !cancelled && setGroup(null));
      return () => {
        cancelled = true;
      };
    }, [id]),
  );

  useEffect(() => {
    if (!myId) return;
    let cancelled = false;
    getGroupMessages(id)
      .then((msgs) => {
        if (cancelled) return;
        setMessages(msgs);
        markGroupRead(id, myId).then(refreshUnread);
      })
      .catch((e) => logError(e, "group.load"));
    const unsubscribe = subscribeGroup(id, (m) => {
      setMessages((prev) =>
        prev.some((x) => x.id === m.id) ? prev : [...prev, m],
      );
      if (m.senderId !== myId) markGroupRead(id, myId).then(refreshUnread);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id, myId, refreshUnread]);

  // "Görüldü": ekran açıkken üyelerin okuma zamanlarını yenile (15 saniyede bir ve yeni mesajda).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = () => getGroupSeen(id).then((m) => active && setSeen(m));
      load();
      const timer = setInterval(load, 15000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [id]),
  );
  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!lastMessageId) return;
    let active = true;
    getGroupSeen(id).then((m) => active && setSeen(m));
    return () => {
      active = false;
    };
  }, [id, lastMessageId]);
  let lastMineIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].senderId === myId) {
      lastMineIndex = i;
      break;
    }
  }

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: group?.name ?? t("groupChat.group"),
      headerRight: () =>
        group ? (
          <View style={styles.headerIcons}>
            {/* Grup sesli odası */}
            <Link
              href={{
                pathname: "/voice",
                params: { kind: "group", id, name: group.name },
              }}
              asChild
            >
              <Pressable
                hitSlop={8}
                accessibilityLabel={t("groupChat.voiceRoom")}
              >
                <Ionicons name="mic-outline" size={24} color={colors.text} />
              </Pressable>
            </Link>
            <Link href={{ pathname: "/group-info", params: { id } }} asChild>
              <Pressable hitSlop={8} accessibilityLabel={t("groupChat.info")}>
                <Ionicons name="people-outline" size={24} color={colors.text} />
              </Pressable>
            </Link>
          </View>
        ) : null,
    });
  }, [navigation, group, id]);

  async function leave() {
    if (!myId) return;
    try {
      await removeMember(id, myId);
      refreshUnread();
      router.dismissTo({ pathname: "/inbox", params: { tab: "groups" } });
    } catch {
      setError(t("groupChat.leaveFailed"));
      setConfirmLeave(false);
    }
  }

  async function send(attach?: { memeId?: string; gif?: ChatGif; q?: string }) {
    if (!body.trim() && !attach?.memeId && !attach?.gif) return;
    setSending(true);
    setError(null);
    try {
      const m = await sendGroupMessage(id, body, spoiler, attach?.memeId, undefined, attach?.gif);
      if (attach?.gif && session) {
        klipyShared(
          attach.gif.kind === "sticker" ? "stickers" : "gifs",
          attach.gif.slug,
          klipyCustomerId(session.user.id),
          attach.q,
        );
      }
      setMessages((prev) =>
        prev.some((x) => x.id === m.id) ? prev : [...prev, m],
      );
      setBody("");
      setSpoiler(false);
    } catch {
      setError(t("communityComments.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  if (group === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (group === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("groupChat.noAccess")}</Text>
      </View>
    );
  }

  const memberList = [...members.values()];

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <FlatList
          ref={listRef}
          data={messages}
          // Satırlar yalnızca veri değişince çizilir: açılan spoiler'lar ve üye adları için de yeniden çiz.
          extraData={{ revealed, members, myId }}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: false })
          }
          ListHeaderComponent={
            <View style={styles.header}>
              {group.media ? (
                <Link
                  href={{
                    pathname: "/media/[id]",
                    params: { id: group.media.id },
                  }}
                  asChild
                >
                  <Pressable
                    style={({ pressed }) => pressed && { opacity: 0.7 }}
                  >
                    <View style={styles.topic}>
                      {group.media.posterUrl ? (
                        <PosterImage
                          source={group.media.posterUrl}
                          title={group.media.title}
                          type={group.media.type}
                          style={styles.poster}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={styles.poster} />
                      )}
                      <View style={styles.flex}>
                        <Text style={styles.topicLabel}>
                          {t("groupChat.topic")}
                        </Text>
                        <Text style={styles.topicTitle} numberOfLines={2}>
                          {group.media.title}
                        </Text>
                        <Text style={styles.muted}>
                          {mediaTypeLabels()[group.media.type]}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.textMuted}
                      />
                    </View>
                  </Pressable>
                </Link>
              ) : group.list ? (
                <Link
                  href={{
                    pathname: "/list/[id]",
                    params: { id: group.list.id },
                  }}
                  asChild
                >
                  <Pressable
                    style={({ pressed }) => pressed && { opacity: 0.7 }}
                  >
                    <View style={styles.topic}>
                      <Ionicons name="list" size={22} color={colors.accent} />
                      <View style={styles.flex}>
                        <Text style={styles.topicLabel}>
                          {t("groupChat.topicList")}
                        </Text>
                        <Text style={styles.topicTitle}>
                          {group.list.title}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.textMuted}
                      />
                    </View>
                  </Pressable>
                </Link>
              ) : null}
              <View style={styles.membersRow}>
                {memberList.slice(0, 8).map((m, i) => (
                  <View
                    key={m.id}
                    style={[styles.memberAvatar, i > 0 && styles.overlap]}
                  >
                    <PersonAvatar
                      name={m.displayName ?? m.username}
                      photoUrl={m.avatarUrl}
                      size={26}
                    />
                  </View>
                ))}
                <Text style={styles.muted}>
                  {" "}
                  {t("groupsList.members", { count: memberList.length })}
                </Text>
              </View>
              <View style={styles.headerActions}>
                <Link
                  href={{ pathname: "/group-info", params: { id } }}
                  asChild
                >
                  <Pressable style={styles.headerAction} hitSlop={4}>
                    <Ionicons
                      name="people-outline"
                      size={15}
                      color={colors.text}
                    />
                    <Text style={styles.headerActionText}>
                      {t("groupChat.membersSettings")}
                    </Text>
                  </Pressable>
                </Link>
                {confirmLeave ? (
                  <>
                    <Pressable
                      onPress={() => setConfirmLeave(false)}
                      style={styles.headerAction}
                      hitSlop={4}
                    >
                      <Text style={styles.headerActionText}>
                        {t("common.cancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={leave}
                      style={[styles.headerAction, styles.leaveConfirm]}
                      hitSlop={4}
                    >
                      <Text style={styles.headerActionText}>
                        {t("groupInfo.confirmLeave")}
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    onPress={() => setConfirmLeave(true)}
                    style={styles.headerAction}
                    hitSlop={4}
                  >
                    <Ionicons
                      name="exit-outline"
                      size={15}
                      color={colors.danger}
                    />
                    <Text style={[styles.headerActionText, styles.leaveText]}>
                      {t("groupInfo.leave")}
                    </Text>
                  </Pressable>
                )}
              </View>
              <GroupEvents
                groupId={id}
                groupName={group.name}
                myId={myId}
                media={
                  group.media
                    ? { id: group.media.id, title: group.media.title }
                    : null
                }
              />
              {messages.length === 0 ? (
                <Text style={styles.empty}>{t("groupChat.empty")}</Text>
              ) : null}
            </View>
          }
          renderItem={({ item, index }) => {
            const mine = item.senderId === myId;
            const sender = members.get(item.senderId);
            const senderName = sender
              ? (sender.displayName ?? sender.username)
              : t("groupChat.formerMember");
            // Aynı kişinin art arda mesajlarında ad ve fotoğraf bir kez.
            const showSender =
              !mine && messages[index - 1]?.senderId !== item.senderId;
            // Spoiler herkes için (gönderen dahil) kapalı başlar; dokununca açılır / kapanır.
            const hidden = item.hasSpoiler && !revealed.has(item.id);
            return (
              <View style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
                {!mine ? (
                  <View style={styles.avatarSlot}>
                    {showSender ? (
                      <PersonAvatar
                        name={senderName}
                        photoUrl={sender?.avatarUrl ?? null}
                        size={28}
                      />
                    ) : null}
                  </View>
                ) : null}
                <View style={styles.bubbleCol}>
                  {showSender ? (
                    <Text style={styles.sender}>{senderName}</Text>
                  ) : null}
                  <Pressable
                    disabled={!item.hasSpoiler}
                    onPress={() =>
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
                    {item.hasSpoiler ? (
                      <View style={styles.spoilerRow}>
                        <Ionicons
                          name={hidden ? "eye-off" : "eye"}
                          size={14}
                          color={colors.text}
                        />
                        <Text style={styles.spoilerLabel}>
                          {hidden
                            ? t("groupChat.spoilerShow")
                            : t("groupChat.spoilerHide")}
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
                              <Text
                                style={styles.mediaCardTitle}
                                numberOfLines={2}
                              >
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
                    {!hidden && item.gif ? <ChatGifView gif={item.gif} /> : null}
                    {hidden || !item.body ? null : (
                      <Text style={styles.bubbleText}>{item.body}</Text>
                    )}
                    <Text style={styles.bubbleTime}>
                      {timeAgoTr(item.createdAt)}
                    </Text>
                  </Pressable>
                  {mine && index === lastMineIndex ? (
                    <SeenLabel
                      seen={seen}
                      at={item.createdAt}
                      others={members.size - 1}
                    />
                  ) : null}
                </View>
              </View>
            );
          }}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {spoiler ? (
          <View style={styles.spoilerBanner}>
            <Ionicons name="eye-off" size={14} color={colors.text} />
            <Text style={styles.spoilerBannerText}>
              {t("groupChat.spoilerBanner")}
            </Text>
          </View>
        ) : null}
        <View style={styles.composer}>
          <Pressable
            onPress={() => setSpoiler((v) => !v)}
            style={[styles.spoilerToggle, spoiler && styles.spoilerOn]}
            hitSlop={6}
            accessibilityLabel={t("groupChat.markSpoiler")}
          >
            <Ionicons
              name={spoiler ? "eye-off" : "eye-off-outline"}
              size={18}
              color={spoiler ? colors.text : colors.textMuted}
            />
          </Pressable>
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
            placeholder={
              spoiler
                ? t("groupChat.spoilerPlaceholder")
                : t("recommendationChat.placeholder")
            }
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
        mediaId={group.media?.id}
        mediaTitle={group.media?.title}
      />
    </SafeAreaView>
  );
}

function SeenLabel({
  seen,
  at,
  others,
}: {
  seen: Map<string, string>;
  at: string;
  others: number;
}) {
  const n = [...seen.values()].filter((r) => r >= at).length;
  if (n === 0) return null;
  return (
    <Text style={styles.seen}>
      {n >= others && others > 0
        ? t("groupChat.seenAll")
        : t("groupChat.seenBy", { n })}
    </Text>
  );
}

const styles = StyleSheet.create({
  seen: {
    color: colors.textMuted,
    fontSize: 11,
    alignSelf: "flex-end",
    marginTop: 2,
    marginRight: 4,
  },
  headerIcons: { flexDirection: "row", alignItems: "center", gap: 18 },
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  list: { padding: 16, paddingTop: 100, gap: 4 },
  header: { gap: 12, marginBottom: 12 },
  topic: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
  },
  poster: {
    width: 44,
    height: 66,
    borderRadius: 6,
    backgroundColor: colors.border,
  },
  topicLabel: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  topicTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  membersRow: { flexDirection: "row", alignItems: "center" },
  memberAvatar: { borderWidth: 2, borderColor: colors.bg, borderRadius: 15 },
  overlap: { marginLeft: -8 },
  muted: { color: colors.textMuted, fontSize: 12 },
  empty: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 19,
  },
  bubbleRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
    marginTop: 2,
  },
  bubbleRowMine: { justifyContent: "flex-end" },
  avatarSlot: { width: 28 },
  bubbleCol: { maxWidth: "78%" },
  sender: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
    marginLeft: 4,
    marginBottom: 2,
    marginTop: 6,
  },
  bubble: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMine: { backgroundColor: colors.accent, borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: colors.surface, borderBottomLeftRadius: 4 },
  bubbleText: { color: colors.text, fontSize: 15, lineHeight: 20 },
  bubbleSpoiler: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.danger,
    gap: 4,
  },
  spoilerLabel: { color: colors.text, fontSize: 13, fontWeight: "700" },
  spoilerBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.danger,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  spoilerBannerText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  headerActions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  headerAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  headerActionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  leaveText: { color: colors.danger },
  leaveConfirm: { backgroundColor: colors.danger },
  spoilerRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  bubbleTime: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 10,
    marginTop: 3,
    textAlign: "right",
  },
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
  mediaCard: {
    flexDirection: "row",
    gap: 10,
    width: 220,
    backgroundColor: "rgba(0,0,0,0.25)",
    borderRadius: 10,
    padding: 8,
    marginBottom: 6,
  },
  mediaPoster: { width: 48, height: 72, borderRadius: 6 },
  mediaCardText: { flex: 1, justifyContent: "center", gap: 3 },
  mediaCardTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  mediaCardMeta: { color: "rgba(255,255,255,0.7)", fontSize: 12 },
  memeBubble: { width: 220, marginBottom: 4 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  spoilerToggle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  spoilerOn: { backgroundColor: colors.danger },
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
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
});
