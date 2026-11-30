import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

/** Ayar satırı → kapsadığı bildirim türleri (sunucudaki notifications.kind). */
const GROUPS: { key: string; label: string; hint: string; icon: keyof typeof Ionicons.glyphMap; kinds: string[] }[] = [
  {
    key: "messages",
    label: "Mesajlar ve öneriler",
    hint: "Birebir sohbet, sana önerilen içerikler",
    icon: "paper-plane-outline",
    kinds: ["message", "recommendation"],
  },
  {
    key: "group",
    label: "Grup sohbetleri",
    hint: "Gruplardaki yeni mesajlar",
    icon: "chatbubbles-outline",
    kinds: ["group"],
  },
  {
    key: "voice",
    label: "Sesli aramalar",
    hint: "Kapatırsan birebir arama telefonunu çaldırmaz",
    icon: "call-outline",
    kinds: ["voice"],
  },
  {
    key: "social",
    label: "Beğeniler ve yorumlar",
    hint: "Yorumuna, paylaşımına gelen beğeni ve cevaplar",
    icon: "heart-outline",
    kinds: ["like", "reply", "comment"],
  },
  {
    key: "follow",
    label: "Yeni takipçiler",
    hint: "Biri seni takip edince",
    icon: "person-add-outline",
    kinds: ["follow"],
  },
  {
    key: "creation",
    label: "Eserler",
    hint: "Takip ettiklerinin yeni eserleri, eser güncellemeleri",
    icon: "color-palette-outline",
    kinds: ["creation"],
  },
  {
    key: "release",
    label: "Çıkışlar",
    hint: "Kütüphanendekilerin çıkışı, yeni bölüm, platforma gelme",
    icon: "sparkles-outline",
    kinds: ["release"],
  },
  {
    key: "price",
    label: "Fiyat düşüşleri",
    hint: "İstediğin oyunlar indirime girince",
    icon: "pricetag-outline",
    kinds: ["price"],
  },
  { key: "list", label: "Listeler", hint: "Seninle liste paylaşılınca", icon: "list-outline", kinds: ["list"] },
  {
    key: "promo",
    label: "Öne çıkarma",
    hint: "Başvurunun onayı, öne çıkarmanın başlaması",
    icon: "megaphone-outline",
    kinds: ["promo"],
  },
];

/**
 * Bildirim ayarları: türüne göre push'u aç / kapat. Kapatılanlar telefona gelmez ama uygulamadaki bildirim listesinde
 * görünmeye devam eder. Moderasyon ve hesap bildirimleri kapatılamaz.
 */
export default function NotificationSettingsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [muted, setMuted] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from("profiles")
      .select("muted_push")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => active && setMuted(new Set((data?.muted_push as string[] | null) ?? [])));
    return () => {
      active = false;
    };
  }, [userId]);

  async function toggle(kinds: string[], on: boolean) {
    if (!muted) return;
    const next = new Set(muted);
    for (const k of kinds) {
      if (on) next.delete(k);
      else next.add(k);
    }
    const prev = muted;
    setMuted(next);
    setError(null);
    const { error: e } = await supabase.rpc("set_muted_push", { p_kinds: [...next] });
    if (e) {
      setMuted(prev);
      setError("Kaydedilemedi, tekrar dene.");
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>
          Kapattığın türler telefonuna bildirim olarak gelmez; uygulamadaki bildirimler listesinde yine görünür.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {muted === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : (
          <View style={styles.card}>
            {GROUPS.map((g, i) => {
              const on = !g.kinds.every((k) => muted.has(k));
              return (
                <View key={g.key} style={[styles.row, i > 0 && styles.rowBorder]}>
                  <Ionicons name={g.icon} size={20} color={colors.accent} />
                  <View style={styles.flex}>
                    <Text style={styles.label}>{g.label}</Text>
                    <Text style={styles.hint}>{g.hint}</Text>
                  </View>
                  <Switch value={on} onValueChange={(v) => toggle(g.kinds, v)} trackColor={{ true: colors.accent }} />
                </View>
              );
            })}
          </View>
        )}
        <Text style={styles.note}>
          Hiç bildirim almak istemiyorsan telefonun Ayarlar → Bildirimler → Momenta bölümünden tamamen kapatabilirsin.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 40, gap: 14 },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 13 },
  spinner: { marginTop: 30 },
  card: { borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
  label: { color: colors.text, fontSize: 15, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
