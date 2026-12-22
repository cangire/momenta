import { formatMoney } from "@momenta/shared";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { logAdEvent, type Promo } from "@/lib/ads";
import { t } from "@/lib/i18n";

const money = formatMoney;

/**
 * Akıştaki kart: "Sponsorlu" (açıkça etiketli reklam) ya da "Fırsat" (izleyeceğin oyun indirimde).
 * Sponsorlu kartlarda gösterim ve tıklama sayılır.
 */
export function PromoCard({ promo }: { promo: Promo }) {
  useEffect(() => {
    if (promo.kind === "sponsored") logAdEvent(promo.id, "view");
  }, [promo]);

  if (promo.kind === "deal") {
    return (
      <Pressable
        onPress={() => router.push({ pathname: "/media/[id]", params: { id: promo.mediaId } })}
        style={({ pressed }) => pressed && { opacity: 0.8 }}
      >
        <View style={styles.card}>
          <View style={styles.label}>
            <Ionicons name="pricetag" size={13} color={colors.ok} />
            <Text style={[styles.labelText, styles.deal]}>{t("promoCard.dealLabel")}</Text>
          </View>
          <View style={styles.row}>
            {promo.posterUrl ? (
              <PosterImage source={promo.posterUrl} title={promo.title} style={styles.poster} contentFit="cover" />
            ) : null}
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={2}>
                {promo.title}
              </Text>
              <Text style={styles.body}>{t("promoCard.discount", { percent: promo.discountPercent })}</Text>
              <View style={styles.prices}>
                <Text style={styles.old}>{money(promo.initialCents, promo.currency)}</Text>
                <Text style={styles.price}>{money(promo.finalCents, promo.currency)}</Text>
              </View>
            </View>
          </View>
        </View>
      </Pressable>
    );
  }

  function open() {
    if (promo.kind !== "sponsored") return;
    logAdEvent(promo.id, "click");
    if (promo.creationId) router.push({ pathname: "/creation/[id]", params: { id: promo.creationId } });
    else if (promo.linkUrl) Linking.openURL(promo.linkUrl);
    else if (promo.mediaId) router.push({ pathname: "/media/[id]", params: { id: promo.mediaId } });
  }

  const image = promo.imageUrl ?? promo.mediaPoster;
  return (
    <Pressable onPress={open} style={({ pressed }) => pressed && { opacity: 0.85 }}>
      <View style={styles.card}>
        <View style={styles.label}>
          <Ionicons name="megaphone-outline" size={13} color={colors.textMuted} />
          <Text style={styles.labelText} numberOfLines={1}>
            {t("promoCard.sponsored", { advertiser: promo.advertiser })}
          </Text>
        </View>
        {image ? <Image source={image} style={styles.image} contentFit="cover" /> : null}
        <Text style={styles.title} numberOfLines={2}>
          {promo.title}
        </Text>
        {promo.body ? (
          <Text style={styles.body} numberOfLines={3}>
            {promo.body}
          </Text>
        ) : null}
        <View style={styles.cta}>
          <Text style={styles.ctaText}>{promo.ctaLabel}</Text>
          <Ionicons name={promo.linkUrl ? "open-outline" : "chevron-forward"} size={16} color={colors.text} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 16,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  label: { flexDirection: "row", alignItems: "center", gap: 5 },
  labelText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  deal: { color: colors.ok },
  image: { width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: colors.surface },
  row: { flexDirection: "row", gap: 12 },
  poster: { width: 80, height: 110, borderRadius: 8, backgroundColor: colors.surface },
  flex: { flex: 1, gap: 4, justifyContent: "center" },
  title: { color: colors.text, fontSize: 17, fontWeight: "800" },
  body: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  prices: { flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 2 },
  old: { color: colors.textMuted, fontSize: 13, textDecorationLine: "line-through" },
  price: { color: colors.ok, fontSize: 17, fontWeight: "900" },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingVertical: 11,
  },
  ctaText: { color: colors.text, fontSize: 15, fontWeight: "800" },
});
