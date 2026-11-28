import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import {
  FEEDBACK_KIND_LABEL,
  getAdminFeedback,
  updateFeedback,
  type Feedback,
  type FeedbackStatus,
} from "@/lib/feedback";
import { timeAgoTr } from "@/lib/reviews";

const TABS: { status: FeedbackStatus | null; label: string }[] = [
  { status: "new", label: "Yeni" },
  { status: "seen", label: "İnceleniyor" },
  { status: "done", label: "Çözüldü" },
  { status: null, label: "Tümü" },
];

/** Yönetici: kullanıcı geri bildirimleri. Durum değiştir, cevap yaz (kullanıcıya bildirim gider). */
export default function AdminFeedbackScreen() {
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
        data={items ?? []}
        keyExtractor={(f) => f.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.tabs}>
            {TABS.map((t) => (
              <Pressable
                key={t.label}
                onPress={() => setTab(t.status)}
                style={[styles.tab, tab === t.status && styles.tabOn]}
              >
                <Text style={[styles.tabText, tab === t.status && styles.tabTextOn]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        }
        ListEmptyComponent={
          items === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Burada geri bildirim yok.</Text>
          )
        }
        renderItem={({ item }) => <FeedbackCard f={item} onChanged={load} />}
      />
    </SafeAreaView>
  );
}

function FeedbackCard({ f, onChanged }: { f: Feedback; onChanged: () => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  async function set(status: FeedbackStatus, withReply = false) {
    setBusy(true);
    try {
      await updateFeedback(f.id, status, withReply ? reply : undefined);
      setReply("");
      onChanged();
    } catch {
      Alert.alert("Olmadı", "Tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  const ctx = [f.context.device, f.context.platform && `${f.context.platform} ${f.context.os ?? ""}`, f.context.app]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={[styles.badge, f.kind === "bug" && styles.badgeBug]}>{FEEDBACK_KIND_LABEL[f.kind]}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          @{f.username} · {timeAgoTr(f.createdAt)}
        </Text>
      </View>
      <Text style={styles.body}>{f.body}</Text>
      {ctx ? <Text style={styles.meta}>{ctx}</Text> : null}
      {f.reply ? (
        <Text style={styles.replied}>
          Cevap: <Text style={styles.body}>{f.reply}</Text>
        </Text>
      ) : null}
      <TextInput
        style={styles.input}
        placeholder="Cevap yaz (kullanıcıya bildirim gider)"
        placeholderTextColor={colors.textMuted}
        value={reply}
        onChangeText={setReply}
        multiline
        maxLength={1000}
      />
      <View style={styles.actions}>
        {f.status === "new" ? (
          <Pressable onPress={() => set("seen")} disabled={busy} style={styles.action}>
            <Text style={styles.actionText}>İnceleniyor</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => set("done", reply.trim().length > 0)}
          disabled={busy}
          style={[styles.action, styles.primary]}
        >
          <Text style={styles.actionText}>{reply.trim() ? "Cevapla ve çöz" : "Çözüldü"}</Text>
        </Pressable>
        {reply.trim() && f.status !== "done" ? (
          <Pressable
            onPress={() => set(f.status === "new" ? "seen" : f.status, true)}
            disabled={busy}
            style={styles.action}
          >
            <Text style={styles.actionText}>Yalnızca cevapla</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 16, paddingTop: 100, gap: 12, paddingBottom: 40 },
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
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: colors.accent,
  },
  badgeBug: { backgroundColor: colors.danger },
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
  primary: { backgroundColor: colors.accent },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
