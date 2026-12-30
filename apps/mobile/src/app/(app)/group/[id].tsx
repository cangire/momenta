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
  type ComponentRef,
} from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { draftKey, useDraft } from "@/lib/drafts";
import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { GroupEvents, type PlanRequest } from "@/components/group-events";
import { deleteMessageAction, replyAction, useConfirmMenu } from "@/components/confirm-menu";
import { GroupInvite } from "@/components/group-invite";
import { MemePicker } from "@/components/meme-picker";
import { PollSheet } from "@/components/poll-sheet";
import { MessageQuote } from "@/components/reply-quote";
import { ReactionSheet } from "@/components/reaction-sheet";
import { ReportSheet } from "@/components/report-sheet";
import { klipyCustomerId, klipyShared } from "@/lib/klipy";
import { PersonAvatar } from "@/components/people-row";
import { ScrollButton } from "@/components/scroll-button";
import { useMessageReactions } from "@/lib/use-message-reactions";
import { useStickToEnd } from "@/lib/use-stick-to-end";
import { colors } from "@/constants/colors";
import {
  asDeletedGroupMessage,
  asReportedGroupMessage,
  canModerate,
  getGroupMessages,
  getMembers,
  getMyGroups,
  getGroupSeen,
  markGroupRead,
  removeGroupMessage,
  removeMember,
  sendGroupMessage,
  subscribeGroup,
  type GroupMember,
  type GroupMessage,
  type GroupSummary,
} from "@/lib/groups";
import { isMessagingRestricted } from "@/lib/message-reports";
import { deleteMessage } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useUnread } from "@/providers/unread-provider";
import { mediaTypeLabels } from "@/lib/labels";
import { GroupHeaderTitle } from "@/components/group-chat/header-title";
import { GroupMessageRow } from "@/components/group-chat/message-row";
import { styles } from "@/components/group-chat/styles";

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
  useDraft(myId ? draftKey(myId, `group:${id}`) : null, body, setBody);
  const [spoiler, setSpoiler] = useState(false);
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [polling, setPolling] = useState(false);
  // Anketin kazananı için açılacak etkinlik; her basışta yeni nesne.
  const [planRequest, setPlanRequest] = useState<PlanRequest | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { openItems, openMessage, openWho, menu } = useConfirmMenu();
  const [reporting, setReporting] = useState<GroupMessage | null>(null);
  const stick = useStickToEnd(messages.at(-1)?.id);
  /** Yanıtlanan mesaj. */
  const [replyId, setReplyId] = useState<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const byId = new Map(messages.map((m) => [m.id, m]));
  const replied = replyId ? byId.get(replyId) : undefined;
  const nameOf = (uid: string | undefined) => {
    if (uid === myId) return t("recommendationChat.replyYou");
    const m = uid ? members.get(uid) : undefined;
    return m ? (m.displayName ?? m.username) : t("groupChat.formerMember");
  };
  const reply = (m: GroupMessage) =>
    replyAction((wait) => {
      setReplyId(m.id);
      setTimeout(() => input.current?.focus(), wait);
    });
  const reactions = useMessageReactions({
    group: true,
    ids: [id],
    myId,
    nameOf: (uid) => {
      const m = members.get(uid);
      return m ? (m.displayName ?? m.username) : t("groupChat.formerMember");
    },
    menu: { openItems, openWho },
  });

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
    const unsubscribe = subscribeGroup(
      id,
      (m) => {
        setMessages((prev) =>
          prev.some((x) => x.id === m.id) ? prev : [...prev, m],
        );
        if (m.senderId !== myId) markGroupRead(id, myId).then(refreshUnread);
      },
      // Gönderen silince içeriği anında kalksın.
      (m) =>
        m.deleted &&
        setMessages((prev) =>
          prev.map((x) => (x.id === m.id ? asDeletedGroupMessage(x, m.removedByAdmin) : x)),
        ),
    );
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
      headerTitle:
        group?.photo || group?.cover ? () => <GroupHeaderTitle group={group} /> : (group?.name ?? t("groupChat.group")),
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
      const m = await sendGroupMessage(id, body, spoiler, attach?.memeId, undefined, attach?.gif, replyId ?? undefined);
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
      setReplyId(null);
      stick.toEnd();
      setSpoiler(false);
    } catch (e) {
      setError(t(isMessagingRestricted(e) ? "chatReport.restricted" : "communityComments.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  const askDelete = (m: GroupMessage) =>
    openMessage(
      t("chatDelete.yourMessage"),
      reactions.pickerFor(m.id),
      reply(m),
      deleteMessageAction(async () => {
        await deleteMessage(m.id, true);
        setMessages((prev) =>
          prev.map((x) => (x.id === m.id ? asDeletedGroupMessage(x) : x)),
        );
      }),
    );

  /** Kurucu ve yönetici başkasının mesajını da siler. */
  const adminDelete = (m: GroupMessage) => ({
    ...deleteMessageAction(async () => {
      await removeGroupMessage(m.id);
      setMessages((prev) => prev.map((x) => (x.id === m.id ? asDeletedGroupMessage(x, true) : x)));
    }),
    warning: t("chatDelete.adminWarning"),
  });

  const askReport = (m: GroupMessage) =>
    openMessage(t("chatReport.message"), reactions.pickerFor(m.id), reply(m), {
      label: t("feedMenu.report"),
      icon: "flag-outline",
      onPress: () => setReporting(m),
    }, ...(canModerate(group?.role, members.get(m.senderId)?.role) ? [adminDelete(m)] : []));
  const reportedSender = reporting ? members.get(reporting.senderId) : undefined;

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
        style={styles.conversation}
        behavior="padding"
      >
        <View style={styles.flex}>
        <FlatList
          {...stick.list}
          data={messages}
          // Satırlar yalnızca veri değişince çizilir: açılan spoiler'lar ve üye adları için de yeniden çiz.
          extraData={{ revealed, members, myId, reactions: reactions.all }}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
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
              {/* Grupta tek başınaysa ilk iş arkadaşlarını çağırmak. */}
              {memberList.length === 1 ? <GroupInvite groupId={id} name={group.name} /> : null}
              <GroupEvents
                groupId={id}
                groupName={group.name}
                myId={myId}
                media={
                  group.media
                    ? { id: group.media.id, title: group.media.title }
                    : null
                }
                request={planRequest}
              />
              {messages.length === 0 ? (
                <Text style={styles.empty}>{t("groupChat.empty")}</Text>
              ) : null}
            </View>
          }
          renderItem={({ item, index }) => (
            <GroupMessageRow
              item={item}
              prevSenderId={messages[index - 1]?.senderId}
              isLastMine={index === lastMineIndex}
              myId={myId}
              members={members}
              revealed={revealed}
              setRevealed={setRevealed}
              seen={seen}
              onDelete={askDelete}
              onReport={askReport}
              reactions={reactions.of(item.id)}
              quote={
                item.replyTo ? (
                  <MessageQuote
                    message={byId.get(item.replyTo)}
                    name={nameOf(byId.get(item.replyTo)?.senderId)}
                    onPress={() => stick.toIndex(messages.findIndex((x) => x.id === item.replyTo))}
                  />
                ) : null
              }
              onReactions={() => reactions.showWho(item.id)}
              onPlan={(o) =>
                setPlanRequest({ id: o.id, title: o.title, type: o.type })
              }
            />
          )}
        />
          <ScrollButton
            to="down"
            visible={stick.away}
            onPress={stick.toEnd}
            label={stick.fresh ? t("common.newMessage") : undefined}
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {spoiler ? (
          <View style={styles.spoilerBanner}>
            <Ionicons name="eye-off" size={14} color={colors.text} />
            <Text style={styles.spoilerBannerText}>
              {t("groupChat.spoilerBanner")}
            </Text>
          </View>
        ) : null}
        {replied ? (
          <View style={styles.replying}>
            <MessageQuote message={replied} name={nameOf(replied.senderId)} onCancel={() => setReplyId(null)} />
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
          <Pressable
            onPress={() => setPolling(true)}
            style={styles.pollBtn}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t("poll.new")}
          >
            <Ionicons
              name="podium-outline"
              size={20}
              color={colors.textMuted}
            />
          </Pressable>
          <TextInput
            testID="group-input"
            ref={input}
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
            testID="group-send"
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
        targetType="group_message"
        targetId={reporting?.id ?? ""}
        title={t("chatReport.title")}
        note={t("chatReport.noteGroup")}
        onSent={(mid) => setMessages((prev) => prev.map((x) => (x.id === mid ? asReportedGroupMessage(x) : x)))}
        person={
          reportedSender
            ? { id: reportedSender.id, name: reportedSender.displayName ?? reportedSender.username }
            : undefined
        }
      />
      <MemePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(memeId) => send({ memeId })}
        onPickGif={(gif, q) => send({ gif, q })}
        mediaId={group.media?.id}
        mediaTitle={group.media?.title}
      />
      {polling ? (
        <PollSheet
          groupId={id}
          onClose={() => setPolling(false)}
          onCreated={() => {
            setPolling(false);
            // Canlı bağlantı kopuksa da anket hemen görünsün.
            getGroupMessages(id)
              .then(setMessages)
              .catch((e) => logError(e, "group.load"));
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
