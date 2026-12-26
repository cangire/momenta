import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommunityComments } from "@/components/community-comments";
import { PersonAvatar } from "@/components/people-row";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { getLibraryActivity, type LibraryActivity } from "@/lib/community";
import { libraryActionText } from "@/lib/feed-groups";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";

/**
 * Akıştaki bir kütüphane hareketinin yorumları ("X izlemeye başladı"). İçeriği bitirmemiş olana başkalarının
 * yorumları "spoiler olabilir" diye kapalı gelir; yazan uyarılmaz, bakan korunur.
 */
export default function ActivityScreen() {
  const { user: userId, media: mediaId } = useLocalSearchParams<{ user: string; media: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const key = `${userId}:${mediaId}`;
  const [state, setState] = useState<{ key: string; data: LibraryActivity | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getLibraryActivity(userId, mediaId)
      .then((data) => !cancelled && setState({ key, data }))
      .catch(() => !cancelled && setState({ key, data: null }));
    return () => {
      cancelled = true;
    };
  }, [userId, mediaId, key]);

  const current = state?.key === key ? state : null;
  if (!current) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  const a = current.data;
  if (!a) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("activityComments.notFound")}</Text>
      </View>
    );
  }
  const name = a.user.displayName ?? a.user.username;
  const action = libraryActionText(
    [
      {
        kind: "library",
        at: a.updatedAt,
        user: a.user,
        media: a.media,
        status: a.status,
        rating: a.rating,
        body: null,
        hasSpoiler: false,
        list: null,
      },
    ],
    a.status,
  );
  // Sahibi de içeriği bitirmediyse (izlemeye başladıysa) başkalarının yorumlarından korunur.
  const guard = !a.viewerDone && !(a.user.id === myId && a.status === "completed");

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.head}>
          <Link href={{ pathname: "/user/[username]", params: { username: a.user.username } }} asChild>
            <Pressable accessibilityLabel={t("common.a11y.openProfile", { name })}>
              <PersonAvatar name={name} photoUrl={a.user.avatarUrl} size={36} />
            </Pressable>
          </Link>
          <View style={styles.flex}>
            <Text style={styles.headText}>
              <Text style={styles.name}>{name}</Text> {action}
            </Text>
            <Text style={styles.muted}>{timeAgoTr(a.updatedAt)}</Text>
          </View>
        </View>
        <Link href={{ pathname: "/media/[id]", params: { id: a.media.id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View style={styles.media}>
              {a.media.posterUrl ? (
                <PosterImage
                  source={a.media.posterUrl}
                  title={a.media.title}
                  type={a.media.type}
                  style={styles.poster}
                  contentFit="cover"
                />
              ) : null}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={3}>
                  {a.media.title}
                </Text>
                <Text style={styles.muted}>{mediaTypeLabels()[a.media.type]}</Text>
                {a.rating ? <Text style={styles.rating}>★ {a.rating}/10</Text> : null}
              </View>
            </View>
          </Pressable>
        </Link>
        <CommunityComments targetType="library" targetId={a.id} ownerId={a.user.id} spoilerGuard={guard} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: 24 },
  content: { padding: 16, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 18 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1, gap: 3 },
  headText: { color: colors.textSoft, fontSize: 15 },
  name: { color: colors.text, fontWeight: "800" },
  muted: { color: colors.textMuted, fontSize: 13 },
  media: { flexDirection: "row", gap: 14, alignItems: "center" },
  poster: { width: 90, height: 135, borderRadius: 8 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  rating: { color: colors.star, fontSize: 14, fontWeight: "700" },
});
