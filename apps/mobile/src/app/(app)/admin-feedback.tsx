import { useFocusEffect } from "expo-router";
import { Pressable } from "@/components/pressable";
import { listPerf } from "@/lib/list-perf";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { withAdminGate } from "@/components/admin-gate";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import {
  feedbackKindLabels,
  getAdminFeedback,
  updateFeedback,
  type Feedback,
  type FeedbackStatus,
} from "@/lib/feedback";
import { timeAgoTr } from "@/lib/reviews";
import { t } from "@/lib/i18n";

const tabs = (): { status: FeedbackStatus | null; label: string }[] => [
  { status: "new", label: t("adminFeedback.tabNew") },
  { status: "seen", label: t("feedback.statusSeen") },
  { status: "done", label: t("feedback.statusDone") },
  { status: null, label: t("adminFeedback.tabAll") },
];

/** Yönetici: kullanıcı geri bildirimleri. Durum değiştir, cevap yaz (kullanıcıya bildirim gider). */
const MOOD_EMOJI: Record<string, string> = { love: "😍", ok: "🙂", bad: "😕" };

function AdminFeedbackScreen() {
  const [tab, setTab] = useState<FeedbackStatus | null>("new");
  const [result, setResult] = useState<{ tab: FeedbackStatus | null; items: Feedback[] } | null>(null);
  const items = result?.tab === tab ? result.items : null;

  const load = useCallback(() => {
    getAdminFeedback(tab)
      .then((list) => setResult({ tab, items: list }))
      .catch(() => setResult({ tab, items: [] }));
  }, [tab]);
  useFocusEffect(load);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerf}
        data={items ?? []}
        keyExtractor={(f) => f.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.tabs}>
            {tabs().map((tab_) => (
              <Pressable
                key={tab_.label}
                onPress={() => setTab(tab_.status)}
                style={[styles.tab, tab === tab_.status && styles.tabOn]}
              >
                <Text style={[styles.tabText, tab === tab_.status && styles.tabTextOn]}>{tab_.label}</Text>
              </Pressable>
            ))}
          </View>
        }
        ListEmptyComponent={
          items === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>{t("adminFeedback.empty")}</Text>
          )
        }
        renderItem={({ item }) => <FeedbackCard f={item} onChanged={load} />}
      />
    </SafeAreaView>
  );
}

function FeedbackCard({ f, onChanged }: { f: Feedback; onChanged: () => void }) {
  // Ajanın yanıt taslağı hazırsa (ve henüz yanıtlanmadıysa) kutuya hazır gelir; düzenleyip onaylarsın.
  const [reply, setReply] = useState(f.ai?.reply && !f.reply ? f.ai.reply : "");
  const [busy, setBusy] = useState(false);

  async function set(status: FeedbackStatus, withReply = false) {
    setBusy(true);
    try {
      await updateFeedback(f.id, status, withReply ? reply : undefined);
      setReply("");
      onChanged();
    } catch {
      Alert.alert(t("adminFeedback.failed"), t("adminFeedback.tryAgain"));
    } finally {
      setBusy(false);
    }
  }

  // Ana sayfadaki "nasıl gidiyor?" kartından geldiyse seçilen ruh hali önde.
  const mood = MOOD_EMOJI[f.context.mood ?? ""];
  const ctx = [
    mood,
    f.context.device,
    f.context.platform && `${f.context.platform} ${f.context.os ?? ""}`,
    f.context.app,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={[styles.badge, f.kind === "bug" && styles.badgeBug]}>{feedbackKindLabels()[f.kind]}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          @{f.username} · {timeAgoTr(f.createdAt)}
        </Text>
      </View>
      <Text style={styles.body}>{f.body}</Text>
      {ctx ? <Text style={styles.meta}>{ctx}</Text> : null}
      <AiBox f={f} />
      {f.reply ? (
        <Text style={styles.replied}>
          {t("adminFeedback.reply")} <Text style={styles.body}>{f.reply}</Text>
        </Text>
      ) : null}
      <TextInput
        style={styles.input}
        placeholder={t("adminFeedback.replyPlaceholder")}
        placeholderTextColor={colors.textMuted}
        value={reply}
        onChangeText={setReply}
        multiline
        maxLength={1000}
      />
      <View style={styles.actions}>
        {f.status === "new" ? (
          <Pressable onPress={() => set("seen")} disabled={busy} style={styles.action}>
            <Text style={styles.actionText}>{t("feedback.statusSeen")}</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => set("done", reply.trim().length > 0)}
          disabled={busy}
          style={[styles.action, styles.primary]}
        >
          <Text style={styles.actionText}>
            {reply.trim() ? t("adminFeedback.replyAndResolve") : t("feedback.statusDone")}
          </Text>
        </Pressable>
        {reply.trim() && f.status !== "done" ? (
          <Pressable
            onPress={() => set(f.status === "new" ? "seen" : f.status, true)}
            disabled={busy}
            style={styles.action}
          >
            <Text style={styles.actionText}>{t("adminFeedback.replyOnly")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Geri bildirim ajanının değerlendirmesi: tür, öncelik, özet, yapılacak iş, benzer bildirim. */
function AiBox({ f }: { f: Feedback }) {
  if (f.aiStatus === "pending") return <Text style={styles.aiPending}>{t("adminFeedback.aiPending")}</Text>;
  if (f.aiStatus === "error" || !f.ai) return <Text style={styles.aiPending}>{t("adminFeedback.aiError")}</Text>;
  const a = f.ai;
  return (
    <View style={styles.ai}>
      <View style={styles.aiRow}>
        <Text style={styles.aiLabel}>{t("adminFeedback.aiTitle")}</Text>
        <Text style={[styles.aiChip, (a.priority === "urgent" || a.priority === "high") && styles.aiChipHot]}>
          {t(`adminFeedback.category.${a.category}`)} · {t(`adminFeedback.priority.${a.priority}`)}
        </Text>
        {a.spam ? <Text style={[styles.aiChip, styles.aiChipHot]}>{t("adminFeedback.spam")}</Text> : null}
      </View>
      <Text style={styles.aiText}>{a.summary}</Text>
      {a.action ? (
        <Text style={styles.aiText}>
          <Text style={styles.aiLabel}>{t("adminFeedback.aiAction")} </Text>
          {a.action}
        </Text>
      ) : null}
      {a.duplicate_of ? <Text style={styles.aiMeta}>{t("adminFeedback.aiDuplicate")}</Text> : null}
    </View>
  );
}

export default withAdminGate(AdminFeedbackScreen);

const styles = StyleSheet.create({
  ai: { gap: 6, padding: 10, borderRadius: 10, backgroundColor: colors.accentSoft },
  aiRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  aiLabel: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  aiChip: { color: colors.textSoft, fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.surface, overflow: "hidden" },
  aiChipHot: { color: colors.text, backgroundColor: colors.dangerFill },
  aiText: { color: colors.textSoft, fontSize: 13, lineHeight: 18 },
  aiMeta: { color: colors.textMuted, fontSize: 12 },
  aiPending: { color: colors.textMuted, fontSize: 12, fontStyle: "italic" },
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 16, paddingTop: HEADER_SPACE, gap: 12, paddingBottom: 40 },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 4, flexWrap: "wrap" },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.text },
  tabText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  tabTextOn: { color: colors.bg },
  spinner: { marginTop: 40 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 40 },
  card: { gap: 8, padding: 14, borderRadius: 12, backgroundColor: colors.surface },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: colors.accentFill,
  },
  badgeBug: { backgroundColor: colors.dangerFill },
  meta: { color: colors.textMuted, fontSize: 12, flexShrink: 1 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  replied: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  input: {
    color: colors.text,
    fontSize: 14,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 44,
  },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  action: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.bg },
  primary: { backgroundColor: colors.accentFill },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
