import Ionicons from "@expo/vector-icons/Ionicons";
import type { CommunityComment } from "@momenta/shared";
import { Link } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { showError } from "@/lib/report-error";
import { t } from "@/lib/i18n";
import { PersonAvatar } from "@/components/people-row";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import {
  deleteComment,
  getComments,
  postComment,
  setCommentLike,
  type CommentTarget,
  type EpisodeRef,
} from "@/lib/community";
import { canCommentOn } from "@/lib/social";
import { tap } from "@/lib/haptics";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";

/**
 * Yorumlar ve eleştiriler: "Eleştiri / öneri" işaretli olanlar üreticinin işini geliştirmesi için ayrı vurgulanır
 * ve süzülebilir. Gönderilen metin önce dil denetiminden geçer; uygunsuzsa gerekçesi gösterilir.
 */
export function CommunityComments({
  targetType,
  targetId,
  ownerId,
  spoilerGuard = false,
  episode,
}: {
  targetType: CommentTarget;
  targetId: string;
  /** Bölüm sohbetinin sahibi yok. */
  ownerId?: string;
  /** targetType "episode" ise bölümün yeri. */
  episode?: EpisodeRef;
  /** Bakan içeriği bitirmedi: başkalarının yorumları "spoiler olabilir" diye kapalı gelir, dokununca açılır. */
  spoilerGuard?: boolean;
}) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [comments, setComments] = useState<CommunityComment[] | null>(null);
  const [onlyCritique, setOnlyCritique] = useState(false);
  const [body, setBody] = useState("");
  const [critique, setCritique] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  // Cevap verilen ana yorum (cevaplara cevap yok: cevabın altındaki "Cevapla" ana yoruma, @adıyla yazar).
  const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Kütüphane hareketlerinde eleştiri işareti yok (üretici eseri değil).
  const critiqueOn = targetType === "creation" || targetType === "meme";
  // Sahibi "yalnızca takipçilerim" dediyse ve takip etmiyorsan yazma alanı yerine kısa not (sunucu da denetler).
  const [canComment, setCanComment] = useState<{ owner: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!myId || !ownerId || myId === ownerId) return;
    let cancelled = false;
    canCommentOn(ownerId).then((ok) => !cancelled && setCanComment({ owner: ownerId, ok }));
    return () => {
      cancelled = true;
    };
  }, [myId, ownerId]);
  const closed = !!canComment && canComment.owner === ownerId && !canComment.ok;

  const load = useCallback(() => {
    getComments(targetType, targetId)
      .then(setComments)
      .catch(() => setComments([]));
  }, [targetType, targetId]);

  useEffect(() => {
    let cancelled = false;
    getComments(targetType, targetId)
      .then((c) => !cancelled && setComments(c))
      .catch(() => !cancelled && setComments([]));
    return () => {
      cancelled = true;
    };
  }, [targetType, targetId]);

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    try {
      await postComment(targetType, targetId, body, critique && !replyTo, replyTo?.id ?? null, episode);
      setBody("");
      setCritique(false);
      setReplyTo(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("communityComments.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  function remove(c: CommunityComment) {
    Alert.alert(t("communityComments.deleteTitle"), t("communityComments.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          await deleteComment(c.id).catch((e) => showError(e, "comments.delete"));
          load();
        },
      },
    ]);
  }

  function reply(c: CommunityComment) {
    const parent = c.parentId ? (comments ?? []).find((x) => x.id === c.parentId) : c;
    if (!parent) return;
    setReplyTo(parent);
    setCritique(false);
    if (c.parentId && c.user.id !== myId) setBody((b) => (b.trim() ? b : `@${c.user.username} `));
    inputRef.current?.focus();
  }

  async function like(c: CommunityComment) {
    const on = !c.likedByMe;
    const patch = (liked: boolean, delta: number) =>
      setComments(
        (list) =>
          list?.map((x) =>
            x.id === c.id ? { ...x, likedByMe: liked, likeCount: Math.max(0, (x.likeCount ?? 0) + delta) } : x,
          ) ?? null,
      );
    patch(on, on ? 1 : -1);
    if (on) tap();
    await setCommentLike(c.id, on).catch(() => patch(!on, on ? -1 : 1));
  }

  const all = comments ?? [];
  const tops = all.filter((c) => !c.parentId);
  const repliesOf = new Map<string, CommunityComment[]>();
  for (const c of all) {
    if (!c.parentId) continue;
    repliesOf.set(c.parentId, [...(repliesOf.get(c.parentId) ?? []), c]);
  }
  const critiques = tops.filter((c) => c.isCritique).length;
  const shown = tops.filter((c) => !onlyCritique || c.isCritique);
  const isOwner = !!myId && myId === ownerId;

  function row(c: CommunityComment, isReply: boolean) {
    const name = c.user.displayName ?? c.user.username;
    return (
      <View key={c.id} style={[styles.comment, isReply && styles.reply, c.isCritique && styles.critique]}>
        <Link href={{ pathname: "/user/[username]", params: { username: c.user.username } }} asChild>
          <Pressable accessibilityLabel={t("common.a11y.openProfile", { name })}>
            <PersonAvatar name={name} photoUrl={c.user.avatarUrl} size={isReply ? 24 : 30} />
          </Pressable>
        </Link>
        <View style={styles.flex}>
          <View style={styles.meta}>
            <Text style={styles.name}>{name}</Text>
            {c.isCritique ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{t("communityComments.critique")}</Text>
              </View>
            ) : null}
            <Text style={styles.time}>{timeAgoTr(c.createdAt)}</Text>
          </View>
          {spoilerGuard && c.user.id !== myId && !revealed.has(c.id) ? (
            <Pressable
              onPress={() => setRevealed((s) => new Set(s).add(c.id))}
              style={styles.spoiler}
              accessibilityRole="button"
            >
              <Ionicons name="eye-off-outline" size={14} color={colors.textMuted} />
              <Text style={styles.spoilerText}>
                {t(targetType === "episode" ? "episodeTalk.mightSpoil" : "communityComments.mightSpoil")}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.body}>{c.body}</Text>
          )}
          <View style={styles.rowActions}>
            <Pressable onPress={() => like(c)} hitSlop={8} style={styles.rowAction} accessibilityRole="button">
              <Ionicons
                name={c.likedByMe ? "heart" : "heart-outline"}
                size={14}
                color={c.likedByMe ? colors.danger : colors.textMuted}
              />
              {c.likeCount ? <Text style={styles.rowActionText}>{c.likeCount}</Text> : null}
            </Pressable>
            <Pressable onPress={() => reply(c)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.rowActionText}>{t("communityComments.reply")}</Text>
            </Pressable>
          </View>
        </View>
        {c.user.id === myId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.delete")}
            onPress={() => remove(c)}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.report")}
            onPress={() => setReporting(c.id)}
            hitSlop={8}
          >
            <Ionicons name="flag-outline" size={16} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>
          {t("communityComments.title")} {comments?.length ? <Text style={styles.count}>{comments.length}</Text> : null}
        </Text>
        {critiques > 0 ? (
          <Pressable
            onPress={() => setOnlyCritique((v) => !v)}
            style={[styles.filter, onlyCritique && styles.filterOn]}
            hitSlop={6}
          >
            <Ionicons name="construct-outline" size={13} color={colors.text} />
            <Text style={styles.filterText}>{t("communityComments.critiques", { count: critiques })}</Text>
          </Pressable>
        ) : null}
      </View>
      {isOwner && critiqueOn ? <Text style={styles.hint}>{t("communityComments.ownerHint")}</Text> : null}
      {spoilerGuard && comments?.some((c) => c.user.id !== myId) ? (
        <Text style={styles.hint}>
          {t(targetType === "episode" ? "episodeTalk.guardHint" : "communityComments.spoilerGuardHint")}
        </Text>
      ) : null}

      {comments === null ? <ActivityIndicator color={colors.accent} /> : null}
      {comments !== null && shown.length === 0 ? (
        <Text style={styles.empty}>
          {targetType === "episode"
            ? t("episodeTalk.none")
            : isOwner
              ? t("communityComments.noneOwner")
              : t("communityComments.noneOther")}
        </Text>
      ) : null}
      {shown.map((c) => (
        <View key={c.id}>
          {row(c, false)}
          {(repliesOf.get(c.id) ?? []).map((r) => row(r, true))}
        </View>
      ))}

      {/* Yazma alanı */}
      {closed ? <Text style={styles.closedNote}>{t("privacy.followersOnlyNote")}</Text> : null}
      <View style={[styles.composer, closed && styles.hidden]}>
        {replyTo ? (
          <View style={styles.replying}>
            <Text style={styles.replyingText} numberOfLines={1}>
              {t("communityComments.replyingTo", { name: replyTo.user.displayName ?? replyTo.user.username })}
            </Text>
            <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
              <Text style={styles.replyingCancel}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        ) : null}
        <TextInput
          ref={inputRef}
          style={styles.input}
          placeholder={
            replyTo
              ? t("communityComments.replyPlaceholder")
              : critique
                ? t("communityComments.critiquePlaceholder")
                : t("communityComments.placeholder")
          }
          placeholderTextColor={colors.textMuted}
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={2000}
        />
        <View style={styles.composerRow}>
          {!isOwner && critiqueOn && !replyTo ? (
            <Pressable onPress={() => setCritique((v) => !v)} style={[styles.toggle, critique && styles.toggleOn]}>
              <Ionicons name="construct-outline" size={14} color={colors.text} />
              <Text style={styles.toggleText}>{t("communityComments.critiqueToggle")}</Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Pressable onPress={send} disabled={sending || !body.trim()} style={styles.send}>
            {sending ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text style={styles.sendText}>{t("common.send")}</Text>
            )}
          </Pressable>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <ReportSheet
        visible={reporting !== null}
        onClose={() => setReporting(null)}
        targetType="comment"
        targetId={reporting ?? ""}
        title={t("communityComments.reportTitle")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  closedNote: { color: colors.textMuted, fontSize: 13, fontStyle: "italic" },
  hidden: { display: "none" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  count: { color: colors.textMuted, fontSize: 16, fontWeight: "600" },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: -6 },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  filterOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  filterText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  empty: { color: colors.textMuted, fontSize: 14 },
  comment: { flexDirection: "row", gap: 10, paddingVertical: 8 },
  reply: { marginLeft: 40, paddingVertical: 6 },
  rowActions: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 4 },
  rowAction: { flexDirection: "row", alignItems: "center", gap: 4 },
  rowActionText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  replying: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  replyingText: { color: colors.textSoft, fontSize: 13, fontWeight: "600", flex: 1 },
  replyingCancel: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  critique: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: "#FBBF24",
  },
  flex: { flex: 1, gap: 3 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  name: { color: colors.text, fontSize: 14, fontWeight: "800" },
  badge: { backgroundColor: "#FBBF24", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  badgeText: { color: "#000", fontSize: 11, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  body: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  spoiler: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  spoilerText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  composer: { gap: 8, marginTop: 4 },
  input: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    color: colors.text,
    fontSize: 15,
    padding: 12,
    minHeight: 70,
    textAlignVertical: "top",
  },
  composerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  toggleOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  toggleText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  send: { backgroundColor: colors.accentFill, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  sendText: { color: colors.text, fontSize: 14, fontWeight: "800" },
  error: { color: colors.danger, fontSize: 13 },
});
