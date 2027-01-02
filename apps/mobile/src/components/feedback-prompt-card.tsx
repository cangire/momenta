import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { checkFeedbackPrompt, type Mood, moodKind, snoozeFeedbackPrompt } from "@/lib/feedback-prompt";
import { t } from "@/lib/i18n";
import { trackEvent } from "@/lib/usage";
import { useAuth } from "@/providers/auth-provider";

const MOODS: { mood: Mood; emoji: string; label: () => string }[] = [
  { mood: "love", emoji: "😍", label: () => t("feedbackPrompt.love") },
  { mood: "ok", emoji: "🙂", label: () => t("feedbackPrompt.ok") },
  { mood: "bad", emoji: "😕", label: () => t("feedbackPrompt.bad") },
];

/** Ana sayfa: "Momenta nasıl gidiyor?" (3 farklı gün kullanımdan sonra bir kez; ayrıntı lib/feedback-prompt.ts). */
export function FeedbackPromptCard() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [visible, setVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (userId) void checkFeedbackPrompt(userId).then((due) => !cancelled && setVisible(due));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (!visible || !userId) return null;

  const close = () => {
    setVisible(false);
    trackEvent("action:feedback_prompt.dismiss");
    void snoozeFeedbackPrompt(userId, false);
  };
  const pick = (mood: Mood) => {
    setVisible(false);
    trackEvent(`action:feedback_prompt.${mood}`);
    void snoozeFeedbackPrompt(userId, true);
    router.push({ pathname: "/feedback", params: { kind: moodKind(mood), mood } });
  };

  return (
    <View style={styles.card} testID="feedback-prompt">
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={styles.title}>{t("feedbackPrompt.title")}</Text>
          <Text style={styles.sub}>{t("feedbackPrompt.sub")}</Text>
        </View>
        <Pressable
          onPress={close}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("feedbackPrompt.close")}
        >
          <Ionicons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={styles.moods}>
        {MOODS.map((m) => (
          <Pressable
            key={m.mood}
            onPress={() => pick(m.mood)}
            style={({ pressed }) => [styles.mood, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
          >
            <Text style={styles.emoji}>{m.emoji}</Text>
            <Text style={styles.moodText}>{m.label()}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 12, marginHorizontal: 20, marginTop: 16 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  flex: { flex: 1 },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  moods: { flexDirection: "row", gap: 8 },
  mood: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.bg },
  emoji: { fontSize: 24 },
  moodText: { color: colors.text, fontSize: 12, fontWeight: "700", textAlign: "center" },
});
