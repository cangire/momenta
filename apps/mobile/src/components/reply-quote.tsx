import { threadPoster, threadTitle, type RecommendationThread } from "@momenta/shared";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Yanıtlanan öneri: kapağı ve adı. Mesaj balonunun içinde (dokununca karta gider) ve yazma alanında. */
export function ReplyQuote({
  thread,
  onPress,
  right,
}: {
  thread: RecommendationThread;
  onPress?: () => void;
  right?: ReactNode;
}) {
  const poster = threadPoster(thread);
  const title = threadTitle(thread);
  const body = (
    <View style={styles.row}>
      {poster ? (
        <PosterImage
          source={poster}
          type={thread.media?.type}
          style={styles.poster}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={styles.text}>
        <Text style={styles.label} numberOfLines={1}>
          {t("recommendationChat.replyLabel")}
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      </View>
    </View>
  );
  return (
    <View style={[styles.quote, right ? styles.wide : null]}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={t("recommendationChat.replyingTo", { title })}
          style={({ pressed }) => pressed && { opacity: 0.7 }}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.flex}>{body}</View>
      )}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  quote: {
    borderRadius: 10,
    padding: 8,
    marginBottom: 6,
    // Balonun rengi ne olursa olsun ayrışsın.
    backgroundColor: "rgba(128,128,128,0.22)",
  },
  wide: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  poster: { width: 30, height: 45, borderRadius: 4, backgroundColor: colors.border },
  text: { flexShrink: 1, gap: 1 },
  label: { color: colors.textSoft, fontSize: 12, fontWeight: "600" },
  title: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
