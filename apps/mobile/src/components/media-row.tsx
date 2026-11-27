import { MEDIA_TYPE_LABELS_TR, type SearchResult } from "@momenta/shared";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";

/** `footer`: satırın altına eklenecek ek bilgi (ör. kütüphane durumu ve puan). */
export function MediaRow({ item, footer }: { item: SearchResult; footer?: ReactNode }) {
  const meta = [MEDIA_TYPE_LABELS_TR[item.type], item.year].filter(Boolean).join(" · ");
  const showScore = item.voteAverage && (item.voteCount ?? 0) > 0;
  return (
    <View style={styles.row}>
      {item.posterUrl ? (
        <Image
          source={item.posterUrl}
          style={[styles.poster, (item.type === "music" || item.type === "podcast") && styles.square]}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <View style={[styles.poster, styles.placeholder]}>
          {item.type === "article" ? <Ionicons name="document-text-outline" size={26} color={colors.textMuted} /> : null}
          {item.type === "music" ? <Ionicons name="musical-notes-outline" size={26} color={colors.textMuted} /> : null}
          {item.type === "podcast" ? <Ionicons name="mic-outline" size={26} color={colors.textMuted} /> : null}
        </View>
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
          {showScore ? (
            <Text style={styles.score}>{`  ★ ${item.voteAverage!.toFixed(1)}`}</Text>
          ) : null}
        </Text>
        {item.genres.length > 0 ? (
          <Text style={styles.genres} numberOfLines={1}>
            {item.genres.slice(0, 3).join(", ")}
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
  score: { color: "#FBBF24" },
});
