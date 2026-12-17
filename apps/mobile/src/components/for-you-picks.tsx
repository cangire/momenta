import { isSquareCover } from "@momenta/shared";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { getSuggestions, type Suggestion } from "@/lib/suggestions";
import { useHiddenTypes } from "@/lib/content-types";

const W = 104;

/** Akış > Sana özel'in başında: kişisel öneriler, yan yana posterler (sunucu önbelleğinden, hızlı). */
export function ForYouPicks() {
  const [all, setItems] = useState<Suggestion[] | null>(null);
  // Kapatılan türler ekranda süzülür: ayar değişince liste yeniden yüklenmeden güncellenir.
  const hidden = useHiddenTypes();
  const items = all?.filter((s) => !hidden.has(s.type)) ?? null;

  useEffect(() => {
    let cancelled = false;
    getSuggestions()
      .then((r) => !cancelled && setItems(r))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items || items.length === 0) return null;

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <Ionicons name="sparkles" size={16} color={colors.accent} />
        <Text style={styles.title}>{t("suggestions.title")}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.slice(0, 12).map((s) => {
          const square = isSquareCover(s.type);
          const h = square ? W : W * 1.5;
          return (
            <Link key={s.id} href={{ pathname: "/media/[id]", params: { id: s.id } }} asChild>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                <View style={styles.card}>
                  {s.posterUrl ? (
                    <PosterImage
                      source={s.posterUrl}
                      title={s.title}
                      type={s.type}
                      style={[styles.poster, { height: h }]}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      transition={150}
                    />
                  ) : (
                    <FallbackCover title={s.title} type={s.type} width={W} height={h} />
                  )}
                  <Text style={styles.name} numberOfLines={2}>
                    {s.title}
                  </Text>
                  <Text style={styles.reason} numberOfLines={2}>
                    {s.reason}
                  </Text>
                </View>
              </Pressable>
            </Link>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 14, marginBottom: 6, marginHorizontal: -16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  row: { paddingHorizontal: 16, gap: 12 },
  card: { width: W },
  poster: { width: W, borderRadius: 10, backgroundColor: colors.surface },
  name: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6, lineHeight: 17, minHeight: 34 },
  reason: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
