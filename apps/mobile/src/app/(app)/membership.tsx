import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { SafeAreaView } from "react-native-safe-area-context";

import { LegalLinks } from "@/components/legal-links";
import { colors } from "@/constants/colors";
import {
  buy,
  getMembershipStatus,
  freeTrial,
  getPlanPackages,
  trialEligible,
  isActive,
  purchasesAvailable,
  restore,
  type MembershipStatus,
  type Plan,
} from "@/lib/purchases";
import { useAuth } from "@/providers/auth-provider";

const PLANS: { id: Plan; title: string; icon: keyof typeof Ionicons.glyphMap; perks: string[] }[] = [
  {
    id: "creator",
    title: "Üretici",
    icon: "color-palette",
    perks: [
      "Sizden gelenler'de kısa film, dizi, animasyon, oyun ve makale paylaş",
      "Yorum ve eleştirilerle eserini geliştir",
      "Profilinde eserlerin",
      "Ayda bir öne çıkarma ücretsiz (akışta ve Öne çıkanlar şeridinde)",
    ],
  },
  {
    id: "supporter",
    title: "Destekçi",
    icon: "heart",
    perks: ["Akışta reklam (sponsorlu kart) yok", "Profilinde destekçi rozeti", "Momenta'nın ücretsiz kalmasına katkı"],
  },
];

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

/** Üyelikler: üretici (paylaşım) ve destekçi (rozet), aylık; satın alma mağaza üzerinden. */
export default function MembershipScreen() {
  const { session, refreshProfile } = useAuth();
  const userId = session?.user.id;
  const [status, setStatus] = useState<MembershipStatus | null>(null);
  const [packages, setPackages] = useState<Partial<Record<Plan, PurchasesPackage>> | null>(null);
  // Ürün başına: ücretsiz denemeden yararlanabilir mi (daha önce kullanmadıysa).
  const [eligible, setEligible] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Plan | "restore" | null>(null);

  const load = useCallback(() => {
    if (!userId) return;
    getMembershipStatus(userId)
      .then(setStatus)
      .catch(() => {});
    if (purchasesAvailable) {
      getPlanPackages(userId)
        .then(async (pk) => {
          setPackages(pk);
          const ids = Object.values(pk)
            .filter((x): x is PurchasesPackage => !!x)
            .map((x) => x.product.identifier);
          if (ids.length) setEligible(await trialEligible(userId, ids));
        })
        .catch(() => setPackages({}));
    }
  }, [userId]);

  useFocusEffect(load);

  async function purchase(plan: Plan) {
    const pkg = packages?.[plan];
    if (!userId || !pkg) return;
    setBusy(plan);
    try {
      const done = await buy(userId, pkg);
      if (done) {
        Alert.alert("Teşekkürler!", "Üyeliğin birkaç saniye içinde etkinleşir.");
        // Webhook sunucuyu günceller; kısa bir süre sonra durumu yeniden oku.
        setTimeout(() => {
          load();
          refreshProfile().catch(() => {});
        }, 4000);
      }
    } catch {
      Alert.alert("Satın alınamadı", "Tekrar dene ya da mağaza hesabını kontrol et.");
    } finally {
      setBusy(null);
    }
  }

  async function restorePurchases() {
    if (!userId) return;
    setBusy("restore");
    try {
      await restore(userId);
      Alert.alert("Geri yüklendi", "Önceki satın alımların kontrol edildi.");
      setTimeout(load, 3000);
    } catch {
      Alert.alert("Geri yüklenemedi", "Tekrar dene.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>
          Momenta herkes için ücretsiz. Üretici üyeliği eser paylaşmak için, destekçi üyeliği ise uygulamayı desteklemek
          isteyenler için.
        </Text>
        {status && !status.paywallOn ? (
          <View style={styles.note}>
            <Ionicons name="gift-outline" size={16} color={colors.text} />
            <Text style={styles.noteText}>Şu an eser paylaşmak herkese ücretsiz.</Text>
          </View>
        ) : null}

        {PLANS.map((p) => {
          const until = p.id === "creator" ? status?.creatorUntil : status?.supporterUntil;
          const active = isActive(until ?? null);
          const pkg = packages?.[p.id];
          const trial = pkg && eligible[pkg.product.identifier] !== false ? freeTrial(pkg) : null;
          return (
            <View key={p.id} style={[styles.card, active && styles.cardActive]}>
              <View style={styles.cardHead}>
                <Ionicons name={p.icon} size={22} color={colors.accent} />
                <Text style={styles.cardTitle}>{p.title}</Text>
                <View style={styles.flex} />
                {pkg ? <Text style={styles.price}>{pkg.product.priceString} / ay</Text> : null}
              </View>
              {trial ? (
                <View style={styles.trial}>
                  <Ionicons name="sparkles" size={14} color={colors.text} />
                  <Text style={styles.trialText}>
                    {trial} ücretsiz dene, sonra {pkg!.product.priceString} / ay. Deneme bitmeden iptal edersen ücret
                    alınmaz.
                  </Text>
                </View>
              ) : null}
              <View></View>
              {p.perks.map((perk) => (
                <View key={perk} style={styles.perk}>
                  <Ionicons name="checkmark" size={16} color={colors.accent} />
                  <Text style={styles.perkText}>{perk}</Text>
                </View>
              ))}
              {active && until ? (
                <Text style={styles.active}>Etkin · {fmt(until)} tarihinde yenilenir</Text>
              ) : !purchasesAvailable ? (
                <Text style={styles.soon}>Yakında</Text>
              ) : packages === null ? (
                <ActivityIndicator color={colors.accent} />
              ) : pkg ? (
                <Pressable
                  onPress={() => purchase(p.id)}
                  disabled={busy !== null}
                  style={({ pressed }) => [styles.buy, pressed && { opacity: 0.8 }]}
                >
                  {busy === p.id ? (
                    <ActivityIndicator color={colors.text} />
                  ) : (
                    <Text style={styles.buyText}>{trial ? `${trial} ücretsiz dene` : "Abone ol"}</Text>
                  )}
                </Pressable>
              ) : (
                <Text style={styles.soon}>Mağazada henüz hazır değil</Text>
              )}
            </View>
          );
        })}

        {purchasesAvailable ? (
          <Pressable onPress={restorePurchases} disabled={busy !== null} style={styles.restore} hitSlop={8}>
            <Text style={styles.restoreText}>
              {busy === "restore" ? "Kontrol ediliyor…" : "Satın alımları geri yükle"}
            </Text>
          </Pressable>
        ) : null}
        <Text style={styles.legal}>
          Abonelik App Store / Google Play hesabından ücretlendirilir ve iptal edilmedikçe her ay yenilenir. Ücretsiz
          deneme sunulan planlarda deneme bitince ilk ücret alınır; deneme süresinde iptal edersen ücret alınmaz. Deneme
          her plan için bir kez kullanılabilir. İptal ve yönetim mağazanın abonelik ayarlarından yapılır.
        </Text>
        <LegalLinks style={styles.legal} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  trial: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "rgba(124,58,237,0.25)",
  },
  trialText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 40, gap: 14 },
  lead: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  note: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 10,
  },
  noteText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 10 },
  cardActive: { borderWidth: 2, borderColor: colors.accent },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { color: colors.text, fontSize: 19, fontWeight: "800" },
  flex: { flex: 1 },
  price: { color: colors.text, fontSize: 15, fontWeight: "800" },
  perk: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  perkText: { flex: 1, color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  active: { color: colors.accent, fontSize: 14, fontWeight: "800" },
  soon: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  buy: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  buyText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  restore: { alignSelf: "center", padding: 6 },
  restoreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  legal: { color: colors.textMuted, fontSize: 11, lineHeight: 16, textAlign: "center" },
});
