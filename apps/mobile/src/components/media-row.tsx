import { type SearchResult, isSquareCover } from "@momenta/shared";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { typeLabelOf } from "@/lib/labels";
import { genreLabel } from "@/lib/genres";
import { formatNumber, t } from "@/lib/i18n";

/** `footer`: satırın altına eklenecek ek bilgi (ör. kütüphane durumu ve puan). */
export function MediaRow({ item, footer }: { item: SearchResult; footer?: ReactNode }) {
  const meta = [typeLabelOf(item), item.year].filter(Boolean).join(" · ");
  const showScore = item.voteAverage && (item.voteCount ?? 0) > 0;
  return (
    <View style={styles.row}>
      {item.posterUrl ? (
        <PosterImage
          source={item.posterUrl}
          title={item.title}
          type={item.type}
          style={[styles.poster, isSquareCover(item.type) && styles.square]}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <FallbackCover
          title={item.title}
          type={item.type}
          width={64}
          height={isSquareCover(item.type) ? 64 : 96}
          radius={8}
        />
      )}
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        {item.originalTitle && item.originalTitle !== item.title ? (
          <Text style={styles.original} numberOfLines={1}>
            {item.originalTitle}
          </Text>
        ) : null}
        <Text style={styles.meta}>
          {meta}
          {item.type === "article" && item.citations ? (
            <Text>{`  · ${t("mediaDetail.citations", { count: formatNumber(item.citations) })}`}</Text>
          ) : null}
          {item.type === "game" && item.steamPositive != null ? (
            <Text>{`  · ${t("search.steamScore", { pct: item.steamPositive })}`}</Text>
          ) : null}
          {showScore ? (
            <Text style={styles.score}>
              {`  ★ ${item.voteAverage!.toFixed(1)}`}
              {item.ratingSource === "momenta" ? ` ${t("search.momentaScore")}` : ""}
            </Text>
          ) : null}
        </Text>
        {item.genres.length > 0 ? (
          <Text style={styles.genres} numberOfLines={1}>
            {item.genres.slice(0, 3).map(genreLabel).join(", ")}
          </Text>
        ) : null}
        {footer}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Uzun başlıklarda metin posterden uzun kalabiliyor: poster ortalanır, boşluk dengelenir.
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 },
  poster: { width: 64, height: 96, borderRadius: 8, backgroundColor: colors.surface },
  // Albüm kapakları kare.
  square: { height: 64 },
  placeholder: { borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  info: { flex: 1, justifyContent: "center", gap: 3 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700", lineHeight: 20 },
  original: { color: colors.textMuted, fontSize: 13 },
  meta: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  genres: { color: colors.textMuted, fontSize: 13 },
  score: { color: colors.star },
});
