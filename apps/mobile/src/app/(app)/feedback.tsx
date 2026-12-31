import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { feedbackKindLabels, getMyFeedback, sendFeedback, type Feedback, type FeedbackKind } from "@/lib/feedback";
import type { Mood } from "@/lib/feedback-prompt";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { success } from "@/lib/haptics";
import { t, serverMessage } from "@/lib/i18n";

const MOODS: Mood[] = ["love", "ok", "bad"];

const KIND_ICON: Record<FeedbackKind, keyof typeof Ionicons.glyphMap> = {
  bug: "bug-outline",
  idea: "bulb-outline",
  other: "chatbubble-ellipses-outline",
};

const hints = (): Record<FeedbackKind, string> => ({
  bug: t("feedback.hintBug"),
  idea: t("feedback.hintIdea"),
  other: t("feedback.hintOther"),
});

/** Geri bildirim: hata / öneri / diğer. Cevaplar burada ve bildirim olarak gelir. */
export default function FeedbackScreen() {
  const { session } = useAuth();
  // Ana sayfadaki "Momenta nasıl gidiyor?" kartından: tür ve ruh hali hazır gelir.
  const params = useLocalSearchParams<{ kind?: string; mood?: string; missing?: string }>();
  const mood = MOODS.includes(params.mood as Mood) ? (params.mood as Mood) : null;
  // Aramada bulunamayan içerik: ad hazır gelir, kullanıcı türünü ve yılını ekler.
  const missing = params.missing?.trim() || null;
  const [kind, setKind] = useState<FeedbackKind>(
    params.kind === "bug" || params.kind === "idea" || params.kind === "other"
      ? params.kind
      : missing
        ? "other"
        : "idea",
  );
  const [body, setBody] = useState(missing ? t("feedback.missingBody", { title: missing }) : "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<Feedback[]>([]);
  const kindLabels = feedbackKindLabels();

  const load = useCallback(() => {
    if (!session) return;
    getMyFeedback(session.user.id)
      .then(setMine)
      .catch((e) => logError(e, "feedback.load"));
  }, [session]);
  useFocusEffect(load);

  async function send() {
    if (body.trim().length < 5) {
      setError(t("feedback.tooShort"));
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendFeedback(kind, body, { ...(mood ? { mood } : {}), ...(missing ? { missing } : {}) });
      setBody("");
      success();
      load();
      Alert.alert(t("feedback.thanks"), t("feedback.thanksBody"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(/sınır|limit/i.test(msg) ? serverMessage(msg) : t("feedback.sendFailed"));
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={styles.lead}>{mood ? t(`feedbackPrompt.lead.${mood}`) : t(missing ? "feedback.missingLead" : "feedback.lead")}</Text>
        <View style={styles.kinds}>
          {(Object.keys(kindLabels) as FeedbackKind[]).map((k) => (
            <Pressable key={k} onPress={() => setKind(k)} style={[styles.kind, kind === k && styles.kindOn]}>
              <Ionicons name={KIND_ICON[k]} size={18} color={kind === k ? colors.bg : colors.text} />
              <Text style={[styles.kindText, kind === k && styles.kindTextOn]}>{kindLabels[k]}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.area}
          placeholder={hints()[kind]}
          placeholderTextColor={colors.textMuted}
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={2000}
        />
        <Text style={styles.note}>{t("feedback.deviceNote")}</Text>
        <ErrorText>{error}</ErrorText>
        <Button title={t("common.send")} onPress={send} loading={sending} />

        {mine.length > 0 ? <Text style={styles.section}>{t("feedback.mine")}</Text> : null}
        {mine.map((f) => (
          <View key={f.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Ionicons name={KIND_ICON[f.kind]} size={15} color={colors.textMuted} />
              <Text style={styles.meta}>
                {kindLabels[f.kind]} · {timeAgoTr(f.createdAt)}
              </Text>
              <View style={styles.flex} />
              <Text style={[styles.status, f.status === "done" && styles.statusDone]}>
                {f.status === "done"
                  ? t("feedback.statusDone")
                  : f.status === "seen"
                    ? t("feedback.statusSeen")
                    : t("feedback.statusSent")}
              </Text>
            </View>
            <Text style={styles.body}>{f.body}</Text>
            {f.reply ? (
              <View style={styles.reply}>
                <Text style={styles.replyLabel}>{t("feedback.team")}</Text>
                <Text style={styles.body}>{f.reply}</Text>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 12, paddingBottom: 40 },
  lead: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  kinds: { flexDirection: "row", gap: 8 },
  kind: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  kindOn: { backgroundColor: colors.text },
  kindText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  kindTextOn: { color: colors.bg },
  area: {
    minHeight: 140,
    color: colors.text,
    fontSize: 15,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    textAlignVertical: "top",
  },
  note: { color: colors.textMuted, fontSize: 12 },
  section: { color: colors.text, fontSize: 17, fontWeight: "800", marginTop: 16 },
  card: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  flex: { flex: 1 },
  meta: { color: colors.textMuted, fontSize: 12 },
  status: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  statusDone: { color: colors.ok },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  reply: { gap: 4, padding: 10, borderRadius: 10, backgroundColor: colors.accentSoft },
  replyLabel: { color: colors.accent, fontSize: 12, fontWeight: "800" },
});
