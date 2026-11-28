import Ionicons from "@expo/vector-icons/Ionicons";
import { formatMoney, type StorePrice } from "@momenta/shared";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";

/** Oyun sayfası: mağazalar arası fiyat karşılaştırması (IsThereAnyDeal). İlk 4 mağaza, gerisi "Tümü"nde. */
export function StorePrices({
  prices: raw,
  low,
}: {
  prices: StorePrice[];
  low: { cents: number; currency: string | null } | null | undefined;
}) {
  const [all, setAll] = useState(false);
  // Aynı mağazanın bölge sürümlerinden (GamesPlanet UK / DE / FR) yalnızca en ucuzu (liste ucuzdan pahalıya).
  const seen = new Set<string>();
  const prices = raw
    .map((p) => ({ ...p, shop: p.shop.replace(/\s+(UK|US|DE|FR|EU|PL|CA|AU|TR)$/i, "").trim() }))
    .filter((p) => (seen.has(p.shop) ? false : (seen.add(p.shop), true)));
  if (prices.length === 0) return null;
  const best = prices[0];
  const shown = all ? prices : prices.slice(0, 4);

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Fiyat karşılaştırma</Text>
      <Text style={styles.sub}>
        En ucuzu {best.shop}: {formatMoney(best.priceCents, best.currency)}
        {low ? ` · son 1 yılın en düşüğü ${formatMoney(low.cents, low.currency)}` : ""}
      </Text>
      {shown.map((p, i) => (
        <Pressable
          key={`${p.shop}-${i}`}
          onPress={() => WebBrowser.openBrowserAsync(p.url)}
          style={({ pressed }) => [styles.row, i === 0 && styles.rowBest, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.shop} numberOfLines={1}>
            {p.shop}
          </Text>
          {p.storeLow && p.cut > 0 ? <Text style={styles.lowTag}>Mağazanın en düşüğü</Text> : null}
          {p.cut > 0 ? <Text style={styles.cut}>-%{p.cut}</Text> : null}
          {p.cut > 0 ? <Text style={styles.regular}>{formatMoney(p.regularCents, p.currency)}</Text> : null}
          <Text style={styles.price}>{formatMoney(p.priceCents, p.currency)}</Text>
          <Ionicons name="open-outline" size={14} color={colors.textMuted} />
        </Pressable>
      ))}
      {prices.length > 4 ? (
        <Pressable onPress={() => setAll((a) => !a)} hitSlop={8}>
          <Text style={styles.more}>{all ? "Daha az göster" : `Tüm mağazalar (${prices.length})`}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.source}>
        Türkiye fiyatları (TL karşılığı) · IsThereAnyDeal · birkaç saatte bir güncellenir
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, marginTop: 28, paddingHorizontal: 20 },
  title: { color: colors.text, fontSize: 19, fontWeight: "800" },
  sub: { color: colors.textSoft, fontSize: 13 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  rowBest: { borderWidth: 1, borderColor: colors.accent },
  shop: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "700" },
  lowTag: { color: colors.accent, fontSize: 10, fontWeight: "800" },
  cut: { color: "#4ade80", fontSize: 13, fontWeight: "800" },
  regular: { color: colors.textMuted, fontSize: 12, textDecorationLine: "line-through" },
  price: { color: colors.text, fontSize: 14, fontWeight: "800" },
  more: { color: colors.accent, fontSize: 13, fontWeight: "700", textAlign: "center", paddingVertical: 4 },
  source: { color: colors.textMuted, fontSize: 11 },
});
