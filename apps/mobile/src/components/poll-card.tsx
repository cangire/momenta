import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";

import { FallbackCover } from "@/components/fallback-cover";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { success, tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import {
  closePoll,
  deletePoll,
  getPoll,
  planWinner,
  pollPercent,
  pollTimeLeft,
  pollWinners,
  votePoll,
  type Poll,
  type PollOption,
} from "@/lib/polls";
import { logError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

/** Sohbette başkalarının oyları bu aralıkla yenilenir (ekran açıkken). */
const REFRESH_MS = 20_000;

type State = { key: string; poll: Poll | null; failed?: boolean };
type Props = ({ pollId: string; postId?: undefined } | { postId: string; pollId?: undefined }) & {
  /** Sohbette: kazanan için etkinlik penceresini açar. */
  onPlan?: (o: PollOption) => void;
};

/**
 * Anket: soru, kapaklar ve oylar. Kapağa dokununca oy verilir, başka kapağa dokununca değişir, aynı kapağa dokununca
 * geri alınır. Oy vermeden sonuç görünmez. Sohbette kimin neye oy verdiği görünür (kartta yazar), akışta yalnızca
 * sayılar. Akışta gönderinin metni soruyu zaten gösterdiği için soru tekrarlanmaz ve anketi olmayan gönderide kart
 * hiç çizilmez.
 */
export function PollCard({ pollId, postId, onPlan }: Props) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const inChat = !!pollId;
  const key = pollId ?? postId ?? "";
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [showVoters, setShowVoters] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [saved, setSaved] = useState<Record<string, "added" | "had">>({});

  const load = useCallback(
    () =>
      getPoll(pollId ? { pollId } : { postId: postId ?? "" })
        .then((poll) => setState({ key, poll }))
        .catch((e) => {
          logError(e, "poll.load");
          // Yenileme başarısızsa eldeki kart kalsın.
          setState((prev) => (prev?.key === key && !prev.failed ? prev : { key, poll: null, failed: true }));
        }),
    [key, pollId, postId],
  );

  const current = state?.key === key ? state : null;
  const live = inChat && current?.poll?.closed !== true;
  useFocusEffect(
    useCallback(() => {
      load();
      if (!live) return;
      const timer = setInterval(load, REFRESH_MS);
      return () => clearInterval(timer);
    }, [load, live]),
  );

  if (!current?.poll) {
    if (!inChat) return null;
    if (!current)
      return (
        <View style={[styles.card, styles.chat, styles.note]}>
          <ActivityIndicator color={colors.text} />
        </View>
      );
    return current.failed ? (
      <Pressable onPress={load} accessibilityRole="button" style={[styles.card, styles.chat, styles.note]}>
        <Ionicons name="refresh" size={15} color={colors.textSoft} />
        <Text style={styles.noteText}>{t("chatPost.loadFailed")}</Text>
      </Pressable>
    ) : (
      <View style={[styles.card, styles.chat, styles.note]}>
        <Text style={styles.noteText}>{t("poll.unavailable")}</Text>
      </View>
    );
  }

  const poll = current.poll;
  const mine = poll.userId === myId;
  const winners = pollWinners(poll);
  const voted = poll.options.filter((o) => o.voters.length);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      logError(e, "poll.action");
      Alert.alert(t("poll.failed"), t("memeDetail.tryAgain"));
    }
    await load();
    setBusy(false);
  }

  function press(o: PollOption) {
    if (poll.closed) {
      router.push({ pathname: "/media/[id]", params: { id: o.id } });
      return;
    }
    tap();
    run(() => votePoll(poll.id, poll.mine === o.id ? null : o.id));
  }

  function confirm(title: string, body: string, action: string, onPress: () => void) {
    Alert.alert(title, body, [
      { text: t("common.cancel"), style: "cancel" },
      { text: action, style: "destructive", onPress },
    ]);
  }

  async function addToList(o: PollOption) {
    if (!myId) return;
    try {
      const added = await planWinner(myId, o.id);
      if (added) success();
      setSaved((prev) => ({ ...prev, [o.id]: added ? "added" : "had" }));
    } catch (e) {
      logError(e, "poll.plan");
      Alert.alert(t("poll.failed"), t("memeDetail.tryAgain"));
    }
  }

  return (
    <View style={[styles.card, inChat && styles.chat]} testID="poll-card">
      {inChat ? <Text style={styles.question}>{poll.question}</Text> : null}
      <View style={styles.grid}>
        {poll.options.map((o) => {
          const chosen = poll.mine === o.id;
          const won = winners.includes(o);
          const percent = pollPercent(poll, o);
          return (
            <Pressable
              key={o.id}
              onPress={() => press(o)}
              onLongPress={() => router.push({ pathname: "/media/[id]", params: { id: o.id } })}
              delayLongPress={350}
              disabled={busy}
              accessibilityRole={poll.closed ? "link" : "radio"}
              accessibilityState={poll.closed ? {} : { checked: chosen, disabled: busy }}
              accessibilityLabel={
                poll.revealed ? `${o.title}, ${t("poll.optionResult", { percent, count: o.votes ?? 0 })}` : o.title
              }
              accessibilityHint={poll.closed ? undefined : t("poll.voteHint")}
              style={styles.option}
            >
              <View style={[styles.frame, (chosen || won) && styles.frameOn]}>
                {o.posterUrl ? (
                  <PosterImage
                    source={o.posterUrl}
                    title={o.title}
                    type={o.type}
                    style={styles.poster}
                    contentFit="cover"
                  />
                ) : (
                  <View style={styles.poster}>
                    <FallbackCover
                      title={o.title}
                      type={o.type}
                      width={inChat ? 72 : 120}
                      height={inChat ? 108 : 180}
                      radius={0}
                    />
                  </View>
                )}
                {chosen || won ? (
                  <View style={styles.badge}>
                    <Ionicons name={won ? "trophy" : "checkmark"} size={13} color={colors.text} />
                  </View>
                ) : null}
              </View>
              {poll.revealed ? (
                <>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${percent}%` }]} />
                  </View>
                  <Text style={styles.percent}>{t("poll.percent", { percent })}</Text>
                </>
              ) : null}
              <Text style={styles.optionTitle} numberOfLines={2}>
                {o.title}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.meta}>
        {t("poll.votes", { count: poll.total })} · {pollTimeLeft(poll)}
      </Text>
      {!poll.closed && !poll.mine ? (
        <Text style={styles.meta}>
          {poll.revealed ? "" : `${t("poll.tapToVote")} `}
          {inChat ? t("poll.namesVisible") : t("poll.namesHidden")}
        </Text>
      ) : null}

      {voted.length ? (
        <>
          <Pressable
            onPress={() => setShowVoters((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ expanded: showVoters }}
            style={styles.link}
          >
            <Text style={styles.linkText}>{t("poll.whoVoted")}</Text>
            <Ionicons name={showVoters ? "chevron-up" : "chevron-down"} size={14} color={colors.text} />
          </Pressable>
          {showVoters
            ? voted.map((o) => (
                <Text key={o.id} style={styles.voters}>
                  <Text style={styles.votersTitle}>{o.title}: </Text>
                  {o.voters.join(", ")}
                </Text>
              ))
            : null}
        </>
      ) : null}

      {winners.length ? (
        <View style={styles.winners}>
          <Text style={styles.winnerLabel}>{winners.length > 1 ? t("poll.tie") : t("poll.winner")}</Text>
          {winners.map((o) => (
            <View key={o.id} style={styles.winner}>
              <Text style={styles.winnerTitle}>{o.title}</Text>
              <View style={styles.actions}>
                {onPlan ? (
                  <Pressable onPress={() => onPlan(o)} accessibilityRole="button" style={styles.action}>
                    <Ionicons name="calendar-outline" size={14} color={colors.text} />
                    <Text style={styles.actionText}>{t("poll.plan")}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => addToList(o)}
                  disabled={!!saved[o.id]}
                  accessibilityRole="button"
                  style={styles.action}
                >
                  <Ionicons name={saved[o.id] ? "checkmark" : "add"} size={14} color={colors.text} />
                  <Text style={styles.actionText}>
                    {saved[o.id] === "added"
                      ? t("poll.added")
                      : saved[o.id] === "had"
                        ? t("poll.alreadyHave")
                        : t("poll.add")}
                  </Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {(mine && !poll.closed) || inChat ? (
        <View style={styles.footer}>
          {mine && !poll.closed ? (
            <Pressable
              onPress={() =>
                confirm(t("poll.end"), t("poll.endConfirm"), t("poll.end"), () => run(() => closePoll(poll.id)))
              }
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.linkText}>{t("poll.end")}</Text>
            </Pressable>
          ) : null}
          {inChat && mine ? (
            <Pressable
              onPress={() =>
                confirm(t("poll.delete"), t("poll.deleteConfirm"), t("common.delete"), () =>
                  run(() => deletePoll(poll.id)),
                )
              }
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.linkText}>{t("common.delete")}</Text>
            </Pressable>
          ) : null}
          {inChat && !mine ? (
            <Pressable onPress={() => setReporting(true)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.linkText}>{t("poll.report")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {inChat && !mine ? (
        <ReportSheet
          visible={reporting}
          onClose={() => setReporting(false)}
          targetType="poll"
          targetId={poll.id}
          title={t("poll.report")}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, marginTop: 10 },
  chat: { width: 236, marginTop: 0, marginBottom: 4, padding: 10, borderRadius: 10, backgroundColor: colors.shade },
  note: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  noteText: { flex: 1, color: colors.textSoft, fontSize: 13, lineHeight: 18 },
  question: { color: colors.text, fontSize: 16, fontWeight: "800", lineHeight: 21 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // Üç sütun; geniş ekranda kapaklar büyümesin.
  option: { width: "30.5%", maxWidth: 120, gap: 4 },
  frame: { borderRadius: 8, borderWidth: 2, borderColor: "transparent", overflow: "hidden" },
  frameOn: { borderColor: colors.accent },
  poster: { width: "100%", aspectRatio: 2 / 3, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentFill,
  },
  track: { height: 5, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  fill: { height: 5, borderRadius: 3, backgroundColor: colors.accent },
  percent: { color: colors.text, fontSize: 13, fontWeight: "800" },
  optionTitle: { color: colors.text, fontSize: 12, fontWeight: "600", lineHeight: 16 },
  meta: { color: colors.textSoft, fontSize: 12, lineHeight: 17 },
  link: { flexDirection: "row", alignItems: "center", gap: 4 },
  linkText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  voters: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
  votersTitle: { color: colors.text, fontWeight: "700" },
  winners: { gap: 8, padding: 10, borderRadius: 10, backgroundColor: colors.accentSoft },
  winnerLabel: { color: colors.text, fontSize: 12, fontWeight: "700" },
  winner: { gap: 8 },
  winnerTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: colors.accentFill,
  },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  footer: { flexDirection: "row", gap: 18 },
});
