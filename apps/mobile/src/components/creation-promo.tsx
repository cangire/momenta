import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { PurchasesStoreProduct } from "react-native-purchases";

import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { getMyCreationPromo, getPromoFreeAvailable, requestCreationPromo, type CreationPromo } from "@/lib/ads";
import { formatDate, t } from "@/lib/i18n";
import { PurchaseInfo } from "@/components/purchase-info";
import { usePaymentsOpen } from "@/lib/payments";
import { buyPromo, getPromoProducts, purchasesAvailable, type PromoDays } from "@/lib/purchases";
import { useAuth } from "@/providers/auth-provider";

const DAYS = [7, 14, 30] as const;

const dateTr = (iso: string) => formatDate(iso, { day: "numeric", month: "long" });

/**
 * Üretici kendi eser sayfasında: eserini öne çıkarma. Başvuru → kısa inceleme → ödeme (uygulama içi satın alma) →
 * akışta sponsorlu kart ve "Sizden gelenler"in üstündeki "Öne çıkanlar" şeridi. Üretici üyelerine ayda bir ücretsiz.
 */
export function CreationPromoPanel({ creationId, title }: { creationId: string; title: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [promo, setPromo] = useState<CreationPromo | null | undefined>(undefined);
  const [form, setForm] = useState<{ title: string; body: string; days: PromoDays } | null>(null);
  const [products, setProducts] = useState<Partial<Record<PromoDays, PurchasesStoreProduct>>>({});
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [free, setFree] = useState(false);
  const open = usePaymentsOpen();

  const load = useCallback(() => {
    getMyCreationPromo(creationId)
      .then(setPromo)
      .catch(() => setPromo(null));
  }, [creationId]);
  useFocusEffect(load);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getPromoFreeAvailable(userId).then((f) => active && setFree(f));
    return () => {
      active = false;
    };
  }, [userId, promo?.status]);

  // Fiyatlar mağazadan (yerel para birimiyle); ürünler tanımlı değilse fiyatsız gösterilir.
  useEffect(() => {
    if (!userId || !purchasesAvailable || !open) return;
    let active = true;
    getPromoProducts(userId)
      .then((p) => active && setProducts(p))
      .catch((e) => logError(e, "creation-promo.load"));
    return () => {
      active = false;
    };
  }, [userId, open]);

  // Ödemeden sonra webhook birkaç saniyede yayına alır: o ana kadar yokla.
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries++;
      const p = await getMyCreationPromo(creationId).catch(() => null);
      if (p?.status === "approved" || tries >= 15) {
        clearInterval(timer);
        setWaiting(false);
        if (p) setPromo(p);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [waiting, creationId]);

  async function submit() {
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      await requestCreationPromo(creationId, form.title, form.body, form.days);
      setForm(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("creationPromo.sendFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function pay(days: PromoDays) {
    const product = products[days];
    if (!userId || !product) return;
    setPaying(true);
    setError(null);
    try {
      if (await buyPromo(userId, product)) setWaiting(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("creationPromo.payFailed"));
    } finally {
      setPaying(false);
    }
  }

  if (promo === undefined) return null;
  // Satış kapalıyken yeni ücretli başvuru alınmaz; süren ya da bekleyen tanıtım ve ücretsiz hak görünmeye devam eder.
  const ongoing = promo?.status === "pending" || promo?.status === "unpaid" || promo?.status === "approved";
  if (open === false && !free && !ongoing) return null;
  const running = promo?.status === "approved" && (!promo.endsAt || new Date(promo.endsAt) > new Date());
  const price = (d: PromoDays) => products[d]?.priceString;
  const unpaidDays = (promo?.days ?? 7) as PromoDays;

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="megaphone-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{t("creationPromo.title")}</Text>
        <View style={styles.flex} />
        <Link href="/creator">
          <Text style={styles.link}>{t("creationPromo.dashboard")}</Text>
        </Link>
      </View>

      {promo?.status === "pending" ? (
        <Text style={styles.text}>
          {t(free ? "creationPromo.pendingFree" : "creationPromo.pendingPaid", { title: promo.title })}
        </Text>
      ) : promo?.status === "unpaid" ? (
        <View style={styles.form}>
          <Text style={styles.text}>{t("creationPromo.approved", { title: promo.title, days: unpaidDays })}</Text>
          {waiting ? (
            <Text style={styles.text}>{t("creationPromo.received")}</Text>
          ) : open && purchasesAvailable && products[unpaidDays] ? (
            <Button
              title={t("creationPromo.payStart", { price: price(unpaidDays) })}
              onPress={() => pay(unpaidDays)}
              loading={paying}
            />
          ) : (
            <Text style={styles.muted}>{t("creationPromo.payUnavailable")}</Text>
          )}
          {!waiting && open && purchasesAvailable && products[unpaidDays] ? <PurchaseInfo /> : null}
          <ErrorText>{error}</ErrorText>
        </View>
      ) : running && promo ? (
        <Text style={styles.text}>
          {promo.endsAt
            ? t("creationPromo.runningUntil", { date: dateTr(promo.endsAt), views: promo.views, clicks: promo.clicks })
            : t("creationPromo.running", { views: promo.views, clicks: promo.clicks })}
        </Text>
      ) : form ? (
        <View style={styles.form}>
          <TextField
            placeholder={t("creationPromo.formTitle")}
            value={form.title}
            onChangeText={(v) => setForm({ ...form, title: v })}
            maxLength={80}
          />
          <TextField
            placeholder={t("creationPromo.formBody")}
            value={form.body}
            onChangeText={(v) => setForm({ ...form, body: v })}
            maxLength={200}
            multiline
          />
          <View style={styles.days}>
            {DAYS.map((d) => (
              <Pressable
                key={d}
                onPress={() => setForm({ ...form, days: d })}
                style={[styles.day, form.days === d && styles.dayOn]}
              >
                <Text style={styles.dayText}>{t("creationPromo.days", { count: d })}</Text>
                {price(d) && !free ? <Text style={styles.dayPrice}>{price(d)}</Text> : null}
              </Pressable>
            ))}
          </View>
          <Text style={styles.muted}>{free ? t("creationPromo.freeNote") : t("creationPromo.paidNote")}</Text>
          <ErrorText>{error}</ErrorText>
          <Button title={t("creationPromo.apply")} onPress={submit} loading={saving} />
          <Pressable onPress={() => setForm(null)} hitSlop={8}>
            <Text style={styles.cancel}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {promo?.status === "rejected" ? (
            <Text style={styles.text}>
              {promo.reviewNote
                ? t("creationPromo.rejectedNote", { note: promo.reviewNote })
                : t("creationPromo.rejected")}
            </Text>
          ) : promo ? (
            <Text style={styles.text}>{t("creationPromo.ended", { views: promo.views, clicks: promo.clicks })}</Text>
          ) : null}
          {open === false && !free ? null : (
            <>
              <Text style={styles.text}>{t("creationPromo.pitch")}</Text>
              <Button
                title={t("creationPromo.title")}
                variant="ghost"
                onPress={() => setForm({ title, body: "", days: 7 })}
              />
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  link: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  text: { color: colors.textSoft, fontSize: 13, lineHeight: 19 },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  form: { gap: 10 },
  days: { flexDirection: "row", gap: 8 },
  day: {
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  dayText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  dayPrice: { color: colors.text, fontSize: 12, marginTop: 1 },
  cancel: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
});
