import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";

interface Action {
  log_id: string;
  target_type: string;
  action: string;
  reason: string | null;
  created_at: string;
  preview: string | null;
  appeal_status: "pending" | "accepted" | "rejected" | null;
  appeal_note: string | null;
  can_appeal: boolean;
}

const TYPE: Record<string, string> = {
  meme: "Anlık / kesit",
  creation: "Eser",
  review: "Yorum",
  reply: "Cevap",
  comment: "Yorum",
};
const ACTION: Record<string, string> = {
  removed: "kaldırıldı",
  unlinked: "içerikten ayrıldı",
  spoiler: "spoiler işaretlendi",
};
const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: "İtiraz inceleniyor (en geç bir hafta)", color: colors.accent },
  accepted: { label: "İtiraz kabul edildi: geri yüklendi", color: "#22C55E" },
  rejected: { label: "İtiraz reddedildi", color: colors.danger },
};

const dateTr = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });

/**
 * Kaldırılan içeriklerim ve itirazlar: yapay zekânın kaldırdığı, içerikten ayırdığı ya da spoiler işaretlediği
 * paylaşımlar. Hatalı bulduğun karara 30 gün içinde bir kez itiraz edebilirsin; yönetici bir hafta içinde inceler.
 */
export default function AppealsScreen() {
  const [items, setItems] = useState<Action[] | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    supabase.rpc("my_moderation_actions").then(({ data }) => setItems((data as Action[]) ?? []));
  }, []);
  useFocusEffect(load);

  async function submit(logId: string) {
    setSaving(true);
    setError(null);
    const { error: e } = await supabase.rpc("appeal_moderation", { p_log: logId, p_reason: reason });
    setSaving(false);
    if (e) {
      setError(e.message);
      return;
    }
    setWriting(null);
    setReason("");
    load();
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.lead}>
          Paylaşımların otomatik denetimden geçer. Kararın hatalı olduğunu düşünüyorsan 30 gün içinde itiraz
          edebilirsin; itirazlar en geç bir hafta içinde incelenir ve sonucu bildirim olarak gelir.
        </Text>
        {items === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : items.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="shield-checkmark-outline" size={28} color={colors.accent} />
            <Text style={styles.emptyText}>Kaldırılan ya da değiştirilen bir paylaşımın yok.</Text>
          </View>
        ) : (
          items.map((a) => {
            const st = a.appeal_status ? STATUS[a.appeal_status] : null;
            return (
              <View key={a.log_id} style={styles.card}>
                <View style={styles.head}>
                  <Text style={styles.title}>
                    {TYPE[a.target_type] ?? "Paylaşım"} {ACTION[a.action] ?? a.action}
                  </Text>
                  <Text style={styles.date}>{dateTr(a.created_at)}</Text>
                </View>
                {a.preview ? (
                  <Text style={styles.preview} numberOfLines={2}>
                    “{a.preview}”
                  </Text>
                ) : null}
                {a.reason ? <Text style={styles.reason}>Neden: {a.reason}</Text> : null}
                {st ? (
                  <Text style={[styles.status, { color: st.color }]}>
                    {st.label}
                    {a.appeal_note ? ` · ${a.appeal_note}` : ""}
                  </Text>
                ) : null}
                {writing === a.log_id ? (
                  <View style={styles.form}>
                    <TextField
                      placeholder="Neden hatalı? (ör. içerikle ilgili, çünkü…)"
                      value={reason}
                      onChangeText={setReason}
                      multiline
                      maxLength={500}
                    />
                    <ErrorText>{error}</ErrorText>
                    <Button title="İtirazı gönder" onPress={() => submit(a.log_id)} loading={saving} />
                    <Pressable onPress={() => setWriting(null)} hitSlop={8}>
                      <Text style={styles.cancel}>Vazgeç</Text>
                    </Pressable>
                  </View>
                ) : a.can_appeal ? (
                  <Pressable
                    onPress={() => {
                      setWriting(a.log_id);
                      setReason("");
                      setError(null);
                    }}
                    style={styles.appeal}
                    hitSlop={6}
                  >
                    <Ionicons name="hand-left-outline" size={15} color={colors.accent} />
                    <Text style={styles.appealText}>İtiraz et</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 40, gap: 12 },
  lead: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  spinner: { marginTop: 30 },
  empty: { alignItems: "center", gap: 8, marginTop: 30 },
  emptyText: { color: colors.textMuted, fontSize: 14 },
  card: { gap: 6, padding: 14, borderRadius: 14, backgroundColor: colors.surface },
  head: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800", flexShrink: 1 },
  date: { color: colors.textMuted, fontSize: 12 },
  preview: { color: colors.textSoft, fontSize: 13, fontStyle: "italic" },
  reason: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  status: { fontSize: 12, fontWeight: "700" },
  form: { gap: 8, marginTop: 4 },
  cancel: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  appeal: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 2 },
  appealText: { color: colors.accent, fontSize: 14, fontWeight: "800" },
});
