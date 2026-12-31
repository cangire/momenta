import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { FallbackCover } from "@/components/fallback-cover";
import { PosterImage } from "@/components/poster-image";
import { colors } from "@/constants/colors";
import type { Suggestion } from "@/lib/suggestions";
import { mediaTypeLabels } from "@/lib/labels";

export type PickItem = { pick: Suggestion; key: string };
export const isPickItem = (x: unknown): x is PickItem => typeof x === "object" && x !== null && "pick" in x;

/**
 * Sana özel akışına serpiştirilen öneri kartı: topluluk henüz küçükken (ya da yeni kullanıcıda) akış boş kalmasın;
 * zevkine göre bir içerik, gerekçesiyle. Dokununca içeriğin sayfası.
 */
export function PickCard({ pick }: { pick: Suggestion }) {
  return (
    <View style={styles.wrap}>
      <Link href={{ pathname: "/media/[id]", params: { id: pick.id } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <View style={styles.card}>
            {pick.posterUrl ? (
              <PosterImage
                source={pick.posterUrl}
                title={pick.title}
                type={pick.type}
                style={styles.poster}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <FallbackCover title={pick.title} type={pick.type} width={64} height={96} radius={8} />
            )}
            <View style={styles.flex}>
              <View style={styles.badge}>
                <Ionicons name="sparkles" size={11} color={colors.accent} />
                <Text style={styles.badgeText}>{t("pickCard.forYou")}</Text>
              </View>
              <Text style={styles.title} numberOfLines={2}>
                {pick.title}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {mediaTypeLabels()[pick.type]}
                {pick.year ? ` · ${pick.year}` : ""}
              </Text>
              {pick.reason ? (
                <Text style={styles.reason} numberOfLines={2}>
                  {pick.reason}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", marginBottom: 14 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  poster: { width: 64, height: 96, borderRadius: 8 },
  flex: { flex: 1, gap: 3 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4 },
  badgeText: { color: colors.accent, fontSize: 11, fontWeight: "800" },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  reason: { color: colors.textSoft, fontSize: 12, lineHeight: 16 },
});
