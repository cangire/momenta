import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PurchasesStoreProduct } from "react-native-purchases";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { getMyCreationPromo, getPromoFreeAvailable, requestCreationPromo, type CreationPromo } from "@/lib/ads";
import { buyPromo, getPromoProducts, purchasesAvailable, type PromoDays } from "@/lib/purchases";
import { useAuth } from "@/providers/auth-provider";

const DAYS = [7, 14, 30] as const;

const dateTr = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });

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
    if (!userId || !purchasesAvailable) return;
    let active = true;
    getPromoProducts(userId)
      .then((p) => active && setProducts(p))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  // Ödemeden sonra webhook birkaç saniyede yayına alır: o ana kadar yokla.
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const t = setInterval(async () => {
      tries++;
      const p = await getMyCreationPromo(creationId).catch(() => null);
      if (p?.status === "approved" || tries >= 15) {
        clearInterval(t);
        setWaiting(false);
        if (p) setPromo(p);
      }
    }, 2000);
    return () => clearInterval(t);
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
      setError(e instanceof Error ? e.message : "Gönderilemedi, tekrar dene.");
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
      setError(e instanceof Error ? e.message : "Ödeme tamamlanamadı, tekrar dene.");
    } finally {
      setPaying(false);
    }
  }

  if (promo === undefined) return null;
  const running = promo?.status === "approved" && (!promo.endsAt || new Date(promo.endsAt) > new Date());
  const price = (d: PromoDays) => products[d]?.priceString;
  const unpaidDays = (promo?.days ?? 7) as PromoDays;

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="megaphone-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>Öne çıkar</Text>
        <View style={styles.flex} />
        <Link href="/creator">
          <Text style={styles.link}>Üretici paneli</Text>
        </Link>
      </View>

      {promo?.status === "pending" ? (
        <Text style={styles.text}>
          &quot;{promo.title}&quot; başvurun inceleniyor. Onaylanınca bildirim gelir
          {free ? "; üyeliğinle bu ayki hakkın olduğu için hemen başlar." : ", sonra ödemeyle başlar."}
        </Text>
      ) : promo?.status === "unpaid" ? (
        <View style={styles.form}>
          <Text style={styles.text}>
            &quot;{promo.title}&quot; onaylandı. Ödemeyi yapınca hemen yayına girer ve {unpaidDays} gün sürer.
          </Text>
          {waiting ? (
            <Text style={styles.text}>Ödeme alındı, yayına alınıyor…</Text>
          ) : purchasesAvailable && products[unpaidDays] ? (
            <Button title={`Öde ve başlat · ${price(unpaidDays)}`} onPress={() => pay(unpaidDays)} loading={paying} />
          ) : (
            <Text style={styles.muted}>Ödeme bu sürümde henüz açık değil.</Text>
          )}
          <ErrorText>{error}</ErrorText>
        </View>
      ) : running && promo ? (
        <Text style={styles.text}>
          Öne çıkarılıyor{promo.endsAt ? ` (${dateTr(promo.endsAt)} tarihine kadar)` : ""}: {promo.views} kişi gördü,{" "}
          {promo.clicks} kişi tıkladı.
        </Text>
      ) : form ? (
        <View style={styles.form}>
          <TextField
            placeholder="Kartta görünecek başlık"
            value={form.title}
            onChangeText={(t) => setForm({ ...form, title: t })}
            maxLength={80}
          />
          <TextField
            placeholder="Kısa tanıtım (isteğe bağlı)"
            value={form.body}
            onChangeText={(t) => setForm({ ...form, body: t })}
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
                <Text style={styles.dayText}>{d} gün</Text>
                {price(d) && !free ? <Text style={styles.dayPrice}>{price(d)}</Text> : null}
              </Pressable>
            ))}
          </View>
          <Text style={styles.muted}>
            {free
              ? "Üretici üyeliğinle bu ayki öne çıkarman ücretsiz."
              : "Ödeme, başvurun onaylandıktan sonra alınır; onaylanmazsa ücret yok."}
          </Text>
          <ErrorText>{error}</ErrorText>
          <Button title="Başvur" onPress={submit} loading={saving} />
          <Pressable onPress={() => setForm(null)} hitSlop={8}>
            <Text style={styles.cancel}>Vazgeç</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {promo?.status === "rejected" ? (
            <Text style={styles.text}>Son başvurun onaylanmadı{promo.reviewNote ? `: ${promo.reviewNote}` : "."}</Text>
          ) : promo ? (
            <Text style={styles.text}>
              Son öne çıkarman bitti: {promo.views} gösterim, {promo.clicks} tıklama.
            </Text>
          ) : null}
          <Text style={styles.text}>
            Eserin, bu türü ve konuyu seven kişilerin akışında (Sana özel dahil) &quot;Sponsorlu&quot; kart olarak ve
            Sizden gelenler&apos;in üstündeki &quot;Öne çıkanlar&quot; şeridinde görünsün.
          </Text>
          <Button title="Öne çıkar" variant="ghost" onPress={() => setForm({ title, body: "", days: 7 })} />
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
  dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  dayPrice: { color: colors.text, fontSize: 11, marginTop: 1 },
  cancel: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
});
