import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { FEEDBACK_KIND_LABEL, getMyFeedback, sendFeedback, type Feedback, type FeedbackKind } from "@/lib/feedback";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { success } from "@/lib/haptics";

const KIND_ICON: Record<FeedbackKind, keyof typeof Ionicons.glyphMap> = {
  bug: "bug-outline",
  idea: "bulb-outline",
  other: "chatbubble-ellipses-outline",
};

const HINT: Record<FeedbackKind, string> = {
  bug: "Ne yapıyordun, ne oldu, ne bekliyordun? (ör. \"Kesit paylaşırken 'Paylaşılamadı' dedi\")",
  idea: "Neyi daha iyi yapabiliriz? Hangi özellik işine yarardı?",
  other: "Aklındakini yaz.",
};

/** Geri bildirim: hata / öneri / diğer. Cevaplar burada ve bildirim olarak gelir. */
export default function FeedbackScreen() {
  const { session } = useAuth();
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<Feedback[]>([]);

  const load = useCallback(() => {
    if (!session) return;
    getMyFeedback(session.user.id)
      .then(setMine)
      .catch(() => {});
  }, [session]);
  useFocusEffect(load);

  async function send() {
    if (body.trim().length < 5) {
      setError("Biraz daha ayrıntı yaz (en az 5 karakter).");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendFeedback(kind, body);
      setBody("");
      success();
      load();
      Alert.alert("Teşekkürler!", "Geri bildirimin bize ulaştı. Cevap yazarsak bildirim gelecek.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(msg.includes("sınır") ? msg : "Gönderilemedi, tekrar dene.");
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.lead}>Momenta&apos;yı birlikte geliştiriyoruz. Her mesajı okuyoruz.</Text>
        <View style={styles.kinds}>
          {(Object.keys(FEEDBACK_KIND_LABEL) as FeedbackKind[]).map((k) => (
            <Pressable key={k} onPress={() => setKind(k)} style={[styles.kind, kind === k && styles.kindOn]}>
              <Ionicons name={KIND_ICON[k]} size={18} color={kind === k ? colors.bg : colors.text} />
              <Text style={[styles.kindText, kind === k && styles.kindTextOn]}>{FEEDBACK_KIND_LABEL[k]}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.area}
          placeholder={HINT[kind]}
          placeholderTextColor={colors.textMuted}
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={2000}
        />
        <Text style={styles.note}>Cihaz modeli ve uygulama sürümü de eklenir (hatayı bulmamız için).</Text>
        <ErrorText>{error}</ErrorText>
        <Button title="Gönder" onPress={send} loading={sending} />

        {mine.length > 0 ? <Text style={styles.section}>Gönderdiklerin</Text> : null}
        {mine.map((f) => (
          <View key={f.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Ionicons name={KIND_ICON[f.kind]} size={15} color={colors.textMuted} />
              <Text style={styles.meta}>
                {FEEDBACK_KIND_LABEL[f.kind]} · {timeAgoTr(f.createdAt)}
              </Text>
              <View style={styles.flex} />
              <Text style={[styles.status, f.status === "done" && styles.statusDone]}>
                {f.status === "done" ? "Çözüldü" : f.status === "seen" ? "İnceleniyor" : "Gönderildi"}
              </Text>
            </View>
            <Text style={styles.body}>{f.body}</Text>
            {f.reply ? (
              <View style={styles.reply}>
                <Text style={styles.replyLabel}>Momenta ekibi</Text>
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
  content: { padding: 20, paddingTop: 100, gap: 12, paddingBottom: 40 },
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
  statusDone: { color: "#4ade80" },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  reply: { gap: 4, padding: 10, borderRadius: 10, borderLeftWidth: 3, borderLeftColor: colors.accent },
  replyLabel: { color: colors.accent, fontSize: 12, fontWeight: "800" },
});
