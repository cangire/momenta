import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { timeAgoTr } from "@/lib/reviews";
import { supabase } from "@/lib/supabase";

interface Report {
  id: string;
  created_at: string;
  reason: string;
  target_type: "user" | "review" | "reply" | "meme" | "creation" | "comment";
  target_id: string;
  reporter: string;
  target_user: string | null;
  target_username: string | null;
  review_body: string | null;
  review_media: string | null;
  report_count: number;
  meme_image: string | null;
  meme_text: string | null;
}

const TYPE_LABEL: Record<string, string> = {
  review: "Yorum (içerik)",
  meme: "Meme",
  creation: "Sizden gelenler",
  comment: "Yorum (Sizden gelenler)",
  user: "Kullanıcı",
};
const DELETE_LABEL: Record<string, string> = {
  review: "Yorumu sil",
  meme: "Meme'i sil",
  creation: "Paylaşımı sil",
  comment: "Yorumu sil",
};

/** Moderasyon (yalnızca yöneticiler): açık şikâyetler; yorumu sil, şikâyeti kapat, profile git. */
export default function AdminScreen() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    supabase.rpc("admin_reports").then(({ data, error: e }) => {
      if (e) setError(e.message);
      setReports((data as Report[]) ?? []);
    });
  }, []);

  useFocusEffect(load);

  /** Aynı hedefe ait tüm açık şikâyetleri kapat. */
  async function resolve(r: Report) {
    setBusy(r.id);
    await supabase
      .from("reports")
      .update({ resolved_at: new Date().toISOString() })
      .eq("target_id", r.target_id)
      .is("resolved_at", null);
    setBusy(null);
    load();
  }

  async function deleteTarget(r: Report) {
    setBusy(r.id);
    const table =
      r.target_type === "meme"
        ? "memes"
        : r.target_type === "creation"
          ? "creations"
          : r.target_type === "comment"
            ? "comments"
            : "reviews";
    const { error: e } = await supabase.from(table).delete().eq("id", r.target_id);
    if (e) setError(e.message);
    else await resolve(r);
    setBusy(null);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={reports ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
        ListEmptyComponent={
          reports === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Açık şikâyet yok.</Text>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item: r }) => (
          <View style={styles.row}>
            <View style={styles.head}>
              <Ionicons
                name={r.target_type === "review" ? "chatbox-ellipses" : r.target_type === "meme" ? "image" : "person"}
                size={16}
                color={colors.danger}
              />
              <Text style={styles.kind}>
                {TYPE_LABEL[r.target_type] ?? "Kullanıcı"}
                {r.report_count > 1 ? ` · ${r.report_count} şikâyet` : ""}
              </Text>
              <Text style={styles.time}>{timeAgoTr(r.created_at)}</Text>
            </View>
            <Text style={styles.reason}>“{r.reason}”</Text>
            <Text style={styles.meta}>
              Şikâyet eden: {r.reporter} · Hedef: {r.target_user ?? "silinmiş"}
            </Text>
            {r.meme_image ? (
              <View>
                <Image source={r.meme_image} style={styles.memeImage} contentFit="cover" />
                {r.meme_text ? <Text style={styles.body}>{r.meme_text}</Text> : null}
              </View>
            ) : null}
            {r.review_body ? (
              <Text style={styles.body} numberOfLines={6}>
                {r.review_body}
              </Text>
            ) : null}
            <View style={styles.actions}>
              {r.target_username ? (
                <Link href={{ pathname: "/user/[username]", params: { username: r.target_username } }} asChild>
                  <Pressable style={styles.action}>
                    <Text style={styles.actionText}>Profili aç</Text>
                  </Pressable>
                </Link>
              ) : null}
              {r.target_type !== "user" && r.target_type !== "reply" && (r.review_body || r.meme_image) ? (
                <Pressable
                  onPress={() => deleteTarget(r)}
                  disabled={busy === r.id}
                  style={[styles.action, styles.danger]}
                >
                  <Text style={styles.actionText}>{DELETE_LABEL[r.target_type] ?? "Sil"}</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => resolve(r)} disabled={busy === r.id} style={styles.action}>
                <Text style={styles.actionText}>{busy === r.id ? "…" : "Kapat"}</Text>
              </Pressable>
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: 100, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 30 },
  error: { color: colors.danger, fontSize: 13, marginBottom: 10 },
  separator: { height: 1, backgroundColor: colors.border },
  row: { paddingVertical: 14, gap: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  kind: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  reason: { color: colors.textSoft, fontSize: 14, fontStyle: "italic" },
  meta: { color: colors.textMuted, fontSize: 12 },
  body: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 10,
  },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  memeImage: { width: "100%", aspectRatio: 16 / 9, borderRadius: 8, backgroundColor: colors.surface, marginBottom: 6 },
  action: { backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  danger: { backgroundColor: colors.danger },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
