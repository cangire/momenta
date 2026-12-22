import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { chatPostHref, getChatPost, type ChatPost, type ChatPostRef } from "@/lib/chat-posts";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";

import { styles } from "./styles";

type State = { key: string; post: ChatPost | null; failed?: boolean };

/**
 * Sohbete gönderilen paylaşım: kim paylaştı, ne için, metnin başı. Bakanın göremediği (silinmiş, gizli hesap,
 * yalnızca takipçilere açık) paylaşım sohbette de açılmaz; spoiler dokunana kadar kapalı.
 */
export function ChatPostCard({ post: ref }: { post: ChatPostRef }) {
  const key = `${ref.type}:${ref.id}`;
  const [state, setState] = useState<State | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    let active = true;
    getChatPost({ type: ref.type, id: ref.id })
      .then((post) => active && setState({ key, post }))
      .catch((e) => {
        logError(e, "chatPost.load");
        if (active) setState({ key, post: null, failed: true });
      });
    return () => {
      active = false;
    };
  }, [key, ref.type, ref.id, attempt]);

  const current = state?.key === key ? state : null;
  if (!current) {
    return (
      <View style={[styles.postCard, styles.postCardNote]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }
  if (current.failed) {
    return (
      <Pressable
        onPress={() => {
          setState(null);
          setAttempt((n) => n + 1);
        }}
        accessibilityRole="button"
        style={[styles.postCard, styles.postCardNote]}
      >
        <Ionicons name="refresh" size={15} color={colors.textSoft} />
        <Text style={styles.postNoteText}>{t("chatPost.loadFailed")}</Text>
      </Pressable>
    );
  }
  const p = current.post;
  if (!p) {
    return (
      <View style={[styles.postCard, styles.postCardNote]}>
        <Ionicons name="lock-closed-outline" size={15} color={colors.textSoft} />
        <Text style={styles.postNoteText}>{t("chatPost.unavailable")}</Text>
      </View>
    );
  }

  const name = p.user.displayName ?? p.user.username;
  const href = chatPostHref(p);
  const title = p.title ?? p.media?.title ?? null;
  const image = p.imageUrl ?? p.media?.posterUrl ?? null;
  const hidden = p.hasSpoiler && !revealed;
  return (
    <View style={styles.postCard}>
      <Pressable
        onPress={() => href && router.push(href)}
        accessibilityRole="link"
        accessibilityLabel={t("chatPost.open", { name })}
        style={({ pressed }) => [styles.postLink, pressed && { opacity: 0.7 }]}
        testID="chat-post-card"
      >
        <View style={styles.postUser}>
          <PersonAvatar name={name} photoUrl={p.user.avatarUrl} size={22} />
          <Text style={styles.postUserName} numberOfLines={1}>
            {name}
          </Text>
        </View>
        {p.meme && !hidden ? <MemeView meme={p.meme} radius={8} /> : null}
        {!p.meme && title ? (
          <View style={styles.postMedia}>
            {image ? (
              <PosterImage
                source={image}
                title={title}
                type={p.media?.type ?? "movie"}
                style={styles.postPoster}
                contentFit="cover"
              />
            ) : null}
            <View style={styles.mediaCardText}>
              <Text style={styles.mediaCardTitle} numberOfLines={2}>
                {title}
              </Text>
              {p.rating ? <Text style={styles.mediaCardMeta}>★ {p.rating}/10</Text> : null}
            </View>
          </View>
        ) : null}
        {p.body && !hidden ? (
          <Text style={styles.postBody} numberOfLines={5}>
            {p.body}
          </Text>
        ) : null}
      </Pressable>
      {/* Bağlantının dışında: iç içe düğmede içteki VoiceOver'dan gizlenir. */}
      {hidden && (p.body || p.meme) ? (
        <Pressable onPress={() => setRevealed(true)} accessibilityRole="button" style={styles.spoilerRow}>
          <Ionicons name="eye-off" size={14} color={colors.text} />
          <Text style={styles.spoilerLabel}>{t("groupChat.spoilerShow")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
