import Ionicons from "@expo/vector-icons/Ionicons";
import { MEDIA_TYPE_LABELS_TR, type Meme } from "@momenta/shared";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommunityComments } from "@/components/community-comments";
import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { deleteMeme, getMeme, isMemeStarred, setMemeLike, setMemeStar } from "@/lib/memes";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";

/** Tek meme: büyük görünüm, beğeni, "Sen de yap", şikâyet / silme. */
export default function MemeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [meme, setMeme] = useState<Meme | null | undefined>(undefined);
  const [reporting, setReporting] = useState(false);
  const [starred, setStarred] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMeme(id)
      .then((m) => !cancelled && setMeme(m))
      .catch(() => !cancelled && setMeme(null));
    isMemeStarred(id).then((v) => !cancelled && setStarred(v));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (meme === undefined) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  if (meme === null) return <Text style={styles.empty}>Bu meme kaldırılmış.</Text>;

  const mine = meme.user.id === session?.user.id;
  const name = meme.user.displayName ?? meme.user.username;

  async function toggleLike() {
    if (!meme) return;
    const liked = !meme.likedByMe;
    setMeme({ ...meme, likedByMe: liked, likeCount: meme.likeCount + (liked ? 1 : -1) });
    try {
      await setMemeLike(meme.id, liked);
    } catch {
      setMeme(meme);
    }
  }

  async function toggleStar() {
    const next = !starred;
    setStarred(next);
    try {
      await setMemeStar(id, next);
    } catch {
      setStarred(!next);
    }
  }

  function remove() {
    Alert.alert("Meme'i sil", "Kalıcı olarak silinecek.", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteMeme(id);
            router.back();
          } catch {
            Alert.alert("Silinemedi", "Tekrar dene.");
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Link href={{ pathname: "/user/[username]", params: { username: meme.user.username } }} asChild>
          <Pressable>
            <View style={styles.header}>
              <PersonAvatar name={name} photoUrl={meme.user.avatarUrl} size={36} />
              <View style={styles.flex}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.time}>{timeAgoTr(meme.createdAt)}</Text>
              </View>
            </View>
          </Pressable>
        </Link>

        <MemeView meme={meme} spoiler={meme.hasSpoiler} />

        <View style={styles.actions}>
          <Pressable onPress={toggleLike} style={styles.action} hitSlop={8}>
            <Ionicons
              name={meme.likedByMe ? "heart" : "heart-outline"}
              size={22}
              color={meme.likedByMe ? colors.danger : colors.text}
            />
            <Text style={styles.actionText}>{meme.likeCount}</Text>
          </Pressable>
          <Pressable onPress={toggleStar} style={styles.action} hitSlop={8} accessibilityLabel="Yıldızla">
            <Ionicons
              name={starred ? "star" : "star-outline"}
              size={21}
              color={starred ? "#FBBF24" : colors.text}
            />
            <Text style={styles.actionText}>{starred ? "Yıldızlı" : "Yıldızla"}</Text>
          </Pressable>
          <Link
            href={{
              pathname: "/meme-new",
              params: meme.media ? { mediaId: meme.media.id, title: meme.media.title } : {},
            }}
            asChild
          >
            <Pressable style={styles.action} hitSlop={8}>
              <Ionicons name="color-wand-outline" size={20} color={colors.text} />
              <Text style={styles.actionText}>Sen de yap</Text>
            </Pressable>
          </Link>
          <View style={styles.flex} />
          {mine ? (
            <Pressable onPress={remove} hitSlop={8}>
              <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
            </Pressable>
          ) : (
            <Pressable onPress={() => setReporting(true)} hitSlop={8}>
              <Ionicons name="flag-outline" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        {meme.media ? (
          <Link href={{ pathname: "/media/[id]", params: { id: meme.media.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.media}>
                <Text style={styles.mediaTitle} numberOfLines={1}>
                  {meme.media.title}
                </Text>
                <Text style={styles.time}>{MEDIA_TYPE_LABELS_TR[meme.media.type]}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </View>
            </Pressable>
          </Link>
        ) : null}

        <CommunityComments targetType="meme" targetId={meme.id} ownerId={meme.user.id} />
      </ScrollView>
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        targetType="meme"
        targetId={meme.id}
        title="Meme'i şikâyet et"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 40, gap: 14 },
  spinner: { marginTop: 140 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 140 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 18 },
  action: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  media: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
  },
  mediaTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
});
