import { formatMoney } from "@momenta/shared";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

interface Deal {
  mediaId: string;
  title: string;
  posterUrl: string | null;
  currency: string;
  initialCents: number;
  finalCents: number;
  discountPercent: number;
  lowestCents: number;
}

const money = formatMoney;

/** Ana sayfa: istek listende / sırandaki, sahip olmadığın ve şu an bir mağazada indirimde olan oyunlar. */
export function DealsShelf() {
  const [deals, setDeals] = useState<Deal[]>([]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      supabase.rpc("my_deals").then(({ data }) => {
        if (cancelled || !data) return;
        type Row = {
          media_id: string;
          title: string;
          poster_url: string | null;
          currency: string;
          initial_cents: number;
          final_cents: number;
          discount_percent: number;
          lowest_cents: number;
        };
        setDeals(
          (data as Row[]).map((r) => ({
            mediaId: r.media_id,
            title: r.title,
            posterUrl: r.poster_url,
            currency: r.currency,
            initialCents: r.initial_cents,
            finalCents: r.final_cents,
            discountPercent: r.discount_percent,
            lowestCents: r.lowest_cents,
          })),
        );
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  if (deals.length === 0) return null;

  return (
    <View style={styles.shelf}>
      <View style={styles.header}>
        <Ionicons name="pricetag" size={17} color={colors.ok} />
        <Text style={styles.title}>{t("dealsShelf.title")}</Text>
        <Text style={styles.count}>{deals.length}</Text>
      </View>
      <FlatList
        horizontal
        scrollsToTop={false}
        data={deals}
        keyExtractor={(d) => d.mediaId}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.mediaId } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <View style={styles.card}>
                <View>
                  {item.posterUrl ? (
                    <PosterImage
                      source={item.posterUrl}
                      title={item.title}
                      style={styles.poster}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <FallbackCover title={item.title} type="game" width={112} height={168} />
                  )}
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{t("storePrices.cut", { cut: item.discountPercent })}</Text>
                  </View>
                </View>
                <Text style={styles.name} numberOfLines={2}>
                  {item.title}
                </Text>
                <View style={styles.prices}>
                  <Text style={styles.final}>{money(item.finalCents, item.currency)}</Text>
                  <Text style={styles.initial}>{money(item.initialCents, item.currency)}</Text>
                </View>
              </View>
            </Pressable>
          </Link>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shelf: { marginTop: 26 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, marginBottom: 10 },
  title: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  row: { paddingHorizontal: 20, gap: 12 },
  card: { width: 112 },
  poster: { width: 112, height: 168, borderRadius: 10, backgroundColor: colors.surface },
  badge: {
    position: "absolute",
    left: 6,
    top: 6,
    backgroundColor: "#16A34A",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  name: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6 },
  prices: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 2 },
  final: { color: colors.ok, fontSize: 13, fontWeight: "800" },
  initial: { color: colors.textMuted, fontSize: 12, textDecorationLine: "line-through" },
});
