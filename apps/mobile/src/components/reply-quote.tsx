import Ionicons from "@expo/vector-icons/Ionicons";
import {
  threadPoster,
  threadTitle,
  type ChatMessage,
  type MediaType,
  type RecommendationThread,
} from "@momenta/shared";
import { StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** Alıntı kutusu. Mesaj balonunun içinde (dokununca yanıtlanana gider) ve yazma alanının üstünde (sağında çarpı). */
function QuoteBox({
  poster,
  label,
  title,
  plain = false,
  onPress,
  onCancel,
}: {
  poster?: { url: string; type?: MediaType } | null;
  label: string;
  title: string;
  /** Mesaj metni: asıl mesajın önüne geçmesin diye ince; eser adı kalın. */
  plain?: boolean;
  onPress?: () => void;
  onCancel?: () => void;
}) {
  const body = (
    <View style={styles.row}>
      {poster ? (
        <PosterImage
          source={poster.url}
          type={poster.type}
          style={styles.poster}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={styles.text}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.title, plain && styles.plain]} numberOfLines={2}>
          {title}
        </Text>
      </View>
    </View>
  );
  return (
    <View style={[styles.quote, onCancel ? styles.wide : null]}>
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
        <View style={onCancel ? styles.flex : null}>{body}</View>
      )}
      {onCancel ? (
        <Pressable onPress={onCancel} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.close")}>
          <Ionicons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

type Actions = { onPress?: () => void; onCancel?: () => void };

/** Yanıtlanan öneri: kapağı ve adı. */
export function ReplyQuote({ thread, ...actions }: { thread: RecommendationThread } & Actions) {
  const poster = threadPoster(thread);
  return (
    <QuoteBox
      poster={poster ? { url: poster, type: thread.media?.type } : null}
      label={t("recommendationChat.replyLabel")}
      title={threadTitle(thread)}
      {...actions}
    />
  );
}

/** Kişi ve grup mesajının alıntıda kullanılan kısmı. */
export type QuotedMessage = Pick<ChatMessage, "body" | "gif" | "deleted" | "reported"> & {
  meme: unknown;
  hasSpoiler?: boolean;
  media?: { type: MediaType; title: string; posterUrl: string | null } | null;
  post?: { type: string } | null;
};

/** Alıntıda görünen metin; silinen, şikâyet edilen ve spoiler içeren mesajın içeriği burada da görünmez. */
export function quoteText(m: QuotedMessage | undefined): string {
  if (!m) return t("recommendationChat.replyHidden");
  if (m.deleted) return t("chatDelete.deleted");
  if (m.reported) return t("chatReport.reported");
  if (m.hasSpoiler) return t("recommendationChat.replySpoiler");
  if (m.body) return m.body;
  if (m.media) return m.media.title;
  if (m.gif?.kind === "sticker") return t("messageReactions.sticker");
  if (m.gif || m.meme) return "GIF";
  return t("groupsList.shared");
}

/** Yanıtlanan mesaj: kimin yazdığı ve metni. Mesaj yüklenmediyse (çok eski, temizlenmiş) içeriği yazmaz. */
export function MessageQuote({
  message,
  name,
  ...actions
}: { message: QuotedMessage | undefined; name: string } & Actions) {
  const media = message && !message.deleted && !message.reported && !message.hasSpoiler ? message.media : null;
  return (
    <QuoteBox
      poster={media?.posterUrl ? { url: media.posterUrl, type: media.type } : null}
      label={message ? name : t("recommendationChat.reply")}
      title={quoteText(message)}
      plain
      {...actions}
      onPress={message ? actions.onPress : undefined}
    />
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
  label: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  title: { color: colors.text, fontSize: 14, fontWeight: "700" },
  plain: { color: colors.textSoft, fontWeight: "400" },
});
