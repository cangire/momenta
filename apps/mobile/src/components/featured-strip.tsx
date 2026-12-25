import Ionicons from "@expo/vector-icons/Ionicons";
import { type CreationKind } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { KIND_ICON } from "@/components/community-tile";
import { colors } from "@/constants/colors";
import { getFeaturedCreations, logAdEvent, type FeaturedCreation } from "@/lib/ads";
import { creationKindLabels } from "@/lib/labels";
import { t } from "@/lib/i18n";

const W = 132;

/**
 * "Sizden gelenler"in üstünde: üreticilerin öne çıkardığı eserler (zevkine yakın olanlar önce). Görülme ve tıklama
 * üreticinin istatistiğine yazılır. Hiç yoksa görünmez.
 */
export function FeaturedStrip() {
  const [items, setItems] = useState<FeaturedCreation[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getFeaturedCreations()
        .then((list) => {
          if (!active) return;
          setItems(list);
          list.forEach((f) => logAdEvent(f.placementId, "view"));
        })
        .catch((e) => logError(e, "featured-strip.load"));
      return () => {
        active = false;
      };
    }, []),
  );

  if (items.length === 0) return null;
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="sparkles" size={14} color={colors.accent} />
        <Text style={styles.title}>{t("featuredStrip.title")}</Text>
        <Text style={styles.sponsored}>{t("featuredStrip.sponsored")}</Text>
      </View>
      <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((f) => {
          const kind = f.kind as CreationKind;
          return (
            <View key={f.placementId} style={styles.card}>
              <Link href={{ pathname: "/creation/[id]", params: { id: f.creationId } }} asChild>
                <Pressable
                  onPress={() => logAdEvent(f.placementId, "click")}
                  style={({ pressed }) => pressed && { opacity: 0.7 }}
                >
                  <View>
                    {f.coverUrl ? (
                      <Image source={f.coverUrl} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
                    ) : (
                      <View style={[styles.cover, styles.placeholder]}>
                        <Ionicons name={KIND_ICON[kind] ?? "sparkles-outline"} size={36} color={colors.accent} />
                      </View>
                    )}
                    <Text style={styles.name} numberOfLines={2}>
                      {f.title}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {creationKindLabels()[kind] ?? ""} · {f.author}
                    </Text>
                  </View>
                </Pressable>
              </Link>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginBottom: 14, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800", flex: 1 },
  sponsored: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  row: { gap: 10 },
  card: { width: W },
  cover: { width: W, height: W, borderRadius: 12, backgroundColor: colors.surface },
  placeholder: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.accent },
  name: { color: colors.text, fontSize: 12, fontWeight: "700", marginTop: 5 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
