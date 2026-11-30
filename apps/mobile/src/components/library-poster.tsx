import Ionicons from "@expo/vector-icons/Ionicons";
import { type LibraryItem } from "@momenta/shared";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { libraryStatusLabel, mediaTypeLabels } from "@/lib/labels";
import { t } from "@/lib/i18n";

function playtime(minutes: number): string {
  return minutes < 60
    ? t("libraryPoster.minutes", { count: minutes })
    : t("libraryPoster.hours", { count: Math.round(minutes / 60) });
}

/** Kaynak rozeti: Steam / Xbox'tan gelenler ya da sahip olunanlar. */
function SourceBadge({ item }: { item: LibraryItem }) {
  // Birleşmiş kayıtlarda (aynı oyun hem Steam hem Xbox) iki rozet de görünür.
  const sources = item.mergedSources ?? [item.ownedPlatform ?? item.source];
  const steam = item.source.startsWith("steam") || sources.some((s) => s.startsWith("steam"));
  const xbox = item.source === "xbox" || sources.includes("xbox");
  if (!steam && !xbox && !item.owned) return null;
  return (
    <View style={[styles.badge, styles.sourceBadge]}>
      <Ionicons
        name={steam ? "logo-steam" : xbox ? "logo-xbox" : "checkmark"}
        size={11}
        color={xbox ? "#5DC21E" : steam ? "#C7D5E0" : "#34D399"}
      />
    </View>
  );
}

/**
 * Kütüphane kartı: poster, üstünde puan / kaynak / oynama süresi rozetleri, altında başlık ve durum.
 * `showStatus`: bölüm başlığı durumu zaten söylüyorsa gizlenebilir.
 */
export function LibraryPoster({ item, width, showStatus }: { item: LibraryItem; width: number; showStatus?: boolean }) {
  const square = item.media.type === "music" || item.media.type === "podcast";
  const height = square ? width : Math.round(width * 1.5);
  const meta = showStatus
    ? libraryStatusLabel(item.media.type, item.status)
    : item.media.originalTitle && square
      ? item.media.originalTitle
      : mediaTypeLabels()[item.media.type];

  return (
    <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={{ width }}>
          <View>
            {item.media.posterUrl ? (
              <PosterImage
                source={item.media.posterUrl}
                title={item.media.title}
                type={item.media.type}
                style={[styles.poster, { width, height }]}
                contentFit="cover"
                transition={150}
                recyclingKey={item.media.id}
              />
            ) : (
              <FallbackCover
                title={item.media.title}
                type={item.media.type}
                subtitle={item.media.originalTitle}
                width={width}
                height={height}
              />
            )}
            {item.rating ? (
              <View style={[styles.badge, styles.ratingBadge]}>
                <Ionicons name="star" size={10} color="#FBBF24" />
                <Text style={styles.badgeText}>{item.rating}</Text>
              </View>
            ) : null}
            {item.progress && item.progress.episode > 0 && item.status === "in_progress" ? (
              <View style={[styles.badge, styles.timeBadge]}>
                <Text style={styles.badgeText}>
                  {t("libraryPoster.progress", { season: item.progress.season, episode: item.progress.episode })}
                </Text>
              </View>
            ) : item.playtimeMinutes ? (
              <View style={[styles.badge, styles.timeBadge]}>
                <Text style={styles.badgeText}>{playtime(item.playtimeMinutes)}</Text>
              </View>
            ) : null}
            <SourceBadge item={item} />
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {item.media.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  poster: { borderRadius: 10, backgroundColor: colors.surface },
  empty: { borderWidth: 1, borderColor: colors.border, padding: 8, justifyContent: "flex-end" },
  fallback: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  badge: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "rgba(0,0,0,0.72)",
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  ratingBadge: { left: 5, bottom: 5 },
  timeBadge: { right: 5, bottom: 5 },
  sourceBadge: { right: 5, top: 5, paddingHorizontal: 4, paddingVertical: 3 },
  badgeText: { color: colors.text, fontSize: 10, fontWeight: "800" },
  title: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6, lineHeight: 17 },
  meta: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
});
