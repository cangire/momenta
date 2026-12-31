import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { PurchaseInfo } from "@/components/purchase-info";
import { getPaymentsOpen } from "@/lib/payments";
import { logError } from "@/lib/report-error";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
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
import { formatDate, t } from "@/lib/i18n";

const plans = (): { id: Plan; title: string; icon: keyof typeof Ionicons.glyphMap; perks: string[] }[] => [
  {
    id: "creator",
    title: t("membership.creator"),
    icon: "color-palette",
    perks: [
      t("membership.creatorPerk1"),
      t("membership.creatorPerk2"),
      t("membership.creatorPerk3"),
      t("membership.creatorPerk4"),
      t("membership.creatorPerk5"),
      t("membership.creatorPerk6"),
    ],
  },
  {
    id: "supporter",
    title: t("membership.supporter"),
    icon: "heart",
    perks: [
      t("membership.supporterPerk1"),
      t("membership.supporterPerk4"),
      t("membership.supporterPerk2"),
      t("membership.supporterPerk5"),
      t("membership.supporterPerk3"),
    ],
  },
];

const fmt = (iso: string) => formatDate(iso, { day: "numeric", month: "long", year: "numeric" });

/** Üyelikler: üretici (paylaşım) ve destekçi (rozet), aylık; satın alma mağaza üzerinden. */
export default function MembershipScreen() {
  const { session, refreshProfile } = useAuth();
  const userId = session?.user.id;
  const [status, setStatus] = useState<MembershipStatus | null>(null);
  const [packages, setPackages] = useState<Partial<Record<Plan, PurchasesPackage>> | null>(null);
  // Satış açık mı: undefined = yükleniyor, null = okunamadı.
  const [open, setOpen] = useState<boolean | null | undefined>(undefined);
  // Ürün başına: ücretsiz denemeden yararlanabilir mi (daha önce kullanmadıysa).
  const [eligible, setEligible] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Plan | "restore" | null>(null);

  const load = useCallback(() => {
    if (!userId) return;
    getMembershipStatus(userId)
      .then(setStatus)
      .catch((e) => logError(e, "membership.status"));
    getPaymentsOpen().then((o) => {
      setOpen(o);
      if (o === null) setPackages({});
      if (!o || !purchasesAvailable) return;
      getPlanPackages(userId)
        .then(async (pk) => {
          setPackages(pk);
          const ids = Object.values(pk)
            .filter((x): x is PurchasesPackage => !!x)
            .map((x) => x.product.identifier);
          if (ids.length) setEligible(await trialEligible(userId, ids));
        })
        .catch((e) => {
          // Mağaza ürünleri alınamadı (ağ, App Store / RevenueCat ayarı): kayda geçsin, ekranda tekrar dene çıksın.
          logError(e, "membership.packages");
          setPackages({});
        });
    });
  }, [userId]);

  useFocusEffect(load);

  async function purchase(plan: Plan) {
    const pkg = packages?.[plan];
    if (!userId || !pkg) return;
    setBusy(plan);
    try {
      const done = await buy(userId, pkg);
      if (done) {
        Alert.alert(t("membership.thanks"), t("membership.thanksBody"));
        // Webhook sunucuyu günceller; kısa bir süre sonra durumu yeniden oku.
        setTimeout(() => {
          load();
          refreshProfile().catch((e) => logError(e, "membership.refreshProfile"));
        }, 4000);
      }
    } catch {
      Alert.alert(t("membership.purchaseFailed"), t("membership.purchaseFailedBody"));
    } finally {
      setBusy(null);
    }
  }

  async function restorePurchases() {
    if (!userId) return;
    setBusy("restore");
    try {
      await restore(userId);
      Alert.alert(t("membership.restored"), t("membership.restoredBody"));
      setTimeout(load, 3000);
    } catch {
      Alert.alert(t("membership.restoreFailed"), t("membership.restoreFailedBody"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{open === false ? t("membership.closed") : t("membership.lead")}</Text>
        {status && !status.paywallOn && open !== false ? (
          <View style={styles.note}>
            <Ionicons name="gift-outline" size={16} color={colors.text} />
            <Text style={styles.noteText}>{t("membership.freeForAll")}</Text>
          </View>
        ) : null}

        {plans().map((p) => {
          const until = p.id === "creator" ? status?.creatorUntil : status?.supporterUntil;
          const active = isActive(until ?? null);
          // Satış kapalı: yalnızca süren üyelik görünür.
          if (open === false && !active) return null;
          const pkg = packages?.[p.id];
          const trial = pkg && eligible[pkg.product.identifier] !== false ? freeTrial(pkg) : null;
          return (
            <View key={p.id} style={[styles.card, active && styles.cardActive]}>
              <View style={styles.cardHead}>
                <Ionicons name={p.icon} size={22} color={colors.accent} />
                <Text style={styles.cardTitle}>{p.title}</Text>
                <View style={styles.flex} />
                {pkg ? (
                  <Text style={styles.price}>{t("membership.perMonth", { price: pkg.product.priceString })}</Text>
                ) : null}
              </View>
              {trial ? (
                <View style={styles.trial}>
                  <Ionicons name="sparkles" size={14} color={colors.text} />
                  <Text style={styles.trialText}>
                    {t("membership.trialInfo", { trial, price: pkg!.product.priceString })}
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
                <Text style={styles.active}>{t("membership.activeRenews", { date: fmt(until) })}</Text>
              ) : !purchasesAvailable ? (
                <Text style={styles.soon}>{t("membership.soon")}</Text>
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
                    <Text style={styles.buyText}>
                      {trial ? t("membership.tryFree", { trial }) : t("membership.subscribe")}
                    </Text>
                  )}
                </Pressable>
              ) : (
                <View style={styles.retryRow}>
                  <Text style={styles.soon}>{t("membership.notReady")}</Text>
                  <Pressable
                    onPress={() => {
                      setPackages(null);
                      load();
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    testID="membership-retry"
                  >
                    <Text style={styles.retry}>{t("common.retry")}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })}

        {purchasesAvailable ? (
          <Pressable onPress={restorePurchases} disabled={busy !== null} style={styles.restore} hitSlop={8}>
            <Text style={styles.restoreText}>
              {busy === "restore" ? t("membership.checking") : t("membership.restore")}
            </Text>
          </Pressable>
        ) : null}
        {open === false ? null : (
          <>
            <Text style={styles.legal}>{t("membership.legal")}</Text>
            <PurchaseInfo />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  retryRow: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  retry: { color: colors.accent, fontWeight: "700" },
  trial: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
  },
  trialText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 14 },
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
  cardTitle: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  flex: { flex: 1 },
  price: { color: colors.text, fontSize: 15, fontWeight: "800" },
  perk: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  perkText: { flex: 1, color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  active: { color: colors.accent, fontSize: 14, fontWeight: "800" },
  soon: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  buy: { backgroundColor: colors.accentFill, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  buyText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  restore: { alignSelf: "center", padding: 6 },
  restoreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  legal: { color: colors.textMuted, fontSize: 12, lineHeight: 16, textAlign: "center" },
});
