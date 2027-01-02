import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommunityComments } from "@/components/community-comments";
import { PersonAvatar } from "@/components/people-row";
import { PollCard } from "@/components/poll-card";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { deletePost, getPost, type PostDetail } from "@/lib/community";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";

/**
 * Akıştan yazılan gönderi ve yorumları. Gönderi bir içeriğe bağlıysa ve bakan o içeriği bitirmediyse başkalarının
 * yorumları "spoiler olabilir" diye kapalı gelir; spoiler işaretli metin de dokunana kadar gizlidir.
 */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const [state, setState] = useState<{ id: string; data: PostDetail | null } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPost(id)
      .then((data) => !cancelled && setState({ id, data }))
      .catch(() => !cancelled && setState({ id, data: null }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const current = state?.id === id ? state : null;
  if (!current) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  const p = current.data;
  if (!p) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("post.notFound")}</Text>
      </View>
    );
  }
  const mine = p.user.id === myId;
  const name = p.user.displayName ?? p.user.username;
  const hidden = p.hasSpoiler && !revealed && !mine;
  // Bağlı içeriği bitirmeyen, başkalarının yorumlarından korunur.
  const guard = !!p.media && !p.viewerDone && !mine;

  function menu() {
    if (!p) return;
    if (!mine) {
      setReporting(true);
      return;
    }
    Alert.alert(t("post.delete"), t("post.deleteConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deletePost(p.id);
            router.back();
          } catch {
            Alert.alert(t("memeDetail.deleteFailed"), t("memeDetail.tryAgain"));
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={menu} hitSlop={10} accessibilityLabel={mine ? t("post.delete") : t("post.report")}>
              <Ionicons name={mine ? "trash-outline" : "flag-outline"} size={20} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        <Link href={{ pathname: "/user/[username]", params: { username: p.user.username } }} asChild>
          <Pressable style={styles.head}>
            <PersonAvatar name={name} photoUrl={p.user.avatarUrl} size={40} />
            <View style={styles.flex}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.muted}>{timeAgoTr(p.createdAt)}</Text>
            </View>
          </Pressable>
        </Link>
        {hidden ? (
          <Pressable onPress={() => setRevealed(true)} style={styles.spoiler}>
            <Ionicons name="eye-off-outline" size={15} color={colors.textMuted} />
            <Text style={styles.spoilerText}>{t("post.spoilerHidden")}</Text>
          </Pressable>
        ) : (
          <Text style={styles.body} selectable>
            {p.body}
          </Text>
        )}
        {p.media ? (
          <Link href={{ pathname: "/media/[id]", params: { id: p.media.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.media}>
                {p.media.posterUrl ? (
                  <PosterImage
                    source={p.media.posterUrl}
                    title={p.media.title}
                    type={p.media.type}
                    style={styles.poster}
                    contentFit="cover"
                  />
                ) : null}
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={2}>
                    {p.media.title}
                  </Text>
                  <Text style={styles.muted}>{mediaTypeLabels()[p.media.type]}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </View>
            </Pressable>
          </Link>
        ) : null}
        {hidden ? null : <PollCard postId={p.id} />}
        <CommunityComments targetType="post" targetId={p.id} ownerId={p.user.id} spoilerGuard={guard} />
      </ScrollView>
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        targetType="post"
        targetId={p.id}
        title={t("post.report")}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: 24 },
  content: { padding: 16, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1, gap: 3 },
  name: { color: colors.text, fontSize: 15, fontWeight: "800" },
  muted: { color: colors.textMuted, fontSize: 13 },
  body: { color: colors.text, fontSize: 18, lineHeight: 26 },
  spoiler: { flexDirection: "row", alignItems: "center", gap: 6 },
  spoilerText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  media: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  poster: { width: 48, height: 72, borderRadius: 6 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
});
