import Ionicons from "@expo/vector-icons/Ionicons";
import { type Meme, type SearchResult } from "@momenta/shared";
import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommunityComments } from "@/components/community-comments";
import { Button, ErrorText, TextField } from "@/components/form";
import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { ReactionButton } from "@/components/reaction-button";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { deleteMeme, getMeme, isMemeStarred, MEME_WORDS, memeKind, setMemeLike, setMemeStar } from "@/lib/memes";
import { MediaLinkPicker } from "@/components/media-link-picker";
import { updateMeme } from "@/lib/community";
import { getMemeAudio, type MemeAudio } from "@/lib/meme-audio";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { tap } from "@/lib/haptics";
import { klipyRemixParams } from "@/lib/gif-remix";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { shareLink } from "@/lib/share";

/** Tek meme: büyük görünüm, beğeni, "Sen de yap", şikâyet / silme. */
export default function MemeScreen() {
  // edit=1: basılı tutma menüsünden "Düzenle" ile gelindi; düzenleme penceresi doğrudan açılır.
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const [meme, setMeme] = useState<Meme | null | undefined>(undefined);
  const [reporting, setReporting] = useState(false);
  const [editing, setEditing] = useState<{
    top: string;
    bottom: string;
    spoiler: boolean;
    /** Bağlı içerik (düzenlemede değiştirilebilir). */
    media: SearchResult | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [starred, setStarred] = useState(false);
  const [sound, setSound] = useState<MemeAudio | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMeme(id)
      .then((m) => {
        if (cancelled) return;
        setMeme(m);
        if (m && edit === "1" && m.user.id === myId) {
          setEditing({
            top: m.topText ?? "",
            bottom: m.bottomText ?? "",
            spoiler: m.hasSpoiler,
            media: m.media
              ? {
                  id: m.media.id,
                  type: m.media.type,
                  title: m.media.title,
                  originalTitle: null,
                  year: null,
                  posterUrl: null,
                  genres: [],
                }
              : null,
          });
        }
      })
      .catch(() => !cancelled && setMeme(null));
    isMemeStarred(id).then((v) => !cancelled && setStarred(v));
    getMemeAudio(id).then((a) => !cancelled && setSound(a));
    return () => {
      cancelled = true;
    };
  }, [id, edit, myId]);

  if (meme === undefined) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  if (meme === null) return <Text style={styles.empty}>{t("memeDetail.removed")}</Text>;

  const mine = meme.user.id === session?.user.id;
  const name = meme.user.displayName ?? meme.user.username;
  const w = MEME_WORDS[memeKind(meme)];

  async function toggleLike() {
    tap();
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
    Alert.alert(t("memeDetail.deleteTitle", { item: w.acc }), t("memeDetail.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteMeme(id);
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
      <Stack.Screen options={{ headerTitle: w.one }} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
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
          <ReactionButton
            effect="like"
            active={meme.likedByMe}
            icon={meme.likedByMe ? "heart" : "heart-outline"}
            size={22}
            color={meme.likedByMe ? colors.danger : colors.text}
            onPress={toggleLike}
            style={styles.action}
            hitSlop={8}
            accessibilityLabel={t("common.a11y.like")}
            accessibilityValue={{ text: String(meme.likeCount) }}
          >
            <Text style={styles.actionText}>{meme.likeCount}</Text>
          </ReactionButton>
          <Pressable
            onPress={() => shareLink("meme", meme.id, t("share.memeText", { author: name }))}
            style={styles.action}
            hitSlop={8}
            accessibilityLabel={t("share.action")}
          >
            <Ionicons name="share-outline" size={20} color={colors.text} />
          </Pressable>
          <ReactionButton
            effect="star"
            active={starred}
            icon={starred ? "star" : "star-outline"}
            size={21}
            color={starred ? colors.star : colors.text}
            onPress={toggleStar}
            style={styles.action}
            hitSlop={8}
            accessibilityLabel={t("memeDetail.star")}
          >
            <Text style={styles.actionText}>{starred ? t("memeDetail.starred") : t("memeDetail.star")}</Text>
          </ReactionButton>
          <Link
            href={{
              pathname: "/meme-new",
              params: {
                ...(meme.media ? { mediaId: meme.media.id, title: meme.media.title } : {}),
                ...(meme.isClip ? { mode: meme.media ? "dub" : "own" } : {}),
                // KLIPY GIF'inden yapılmışsa editör aynı GIF'le açılır (remix).
                ...(klipyRemixParams(meme) ?? {}),
              },
            }}
            asChild
          >
            <Pressable style={styles.action} hitSlop={8}>
              <Ionicons name="color-wand-outline" size={20} color={colors.text} />
              <Text style={styles.actionText}>{t("memeDetail.makeYours")}</Text>
            </Pressable>
          </Link>
          <View style={styles.flex} />
          {mine ? (
            <View style={styles.ownActions}>
              <Pressable
                onPress={() =>
                  setEditing({
                    top: meme.topText ?? "",
                    bottom: meme.bottomText ?? "",
                    spoiler: meme.hasSpoiler,
                    media: meme.media
                      ? {
                          id: meme.media.id,
                          type: meme.media.type,
                          title: meme.media.title,
                          originalTitle: null,
                          year: null,
                          posterUrl: null,
                          genres: [],
                        }
                      : null,
                  })
                }
                hitSlop={8}
                accessibilityLabel={t("common.edit")}
              >
                <Ionicons name="create-outline" size={21} color={colors.text} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.delete")}
                onPress={remove}
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.report")}
              onPress={() => setReporting(true)}
              hitSlop={8}
            >
              <Ionicons name="flag-outline" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        {sound?.url ? (
          // Sesler: bu memenin sesini başka bir sahnede, fragman kesitinde ya da kendi videonda kullan.
          <Link
            href={{
              pathname: "/meme-new",
              params: {
                ...(meme.media ? { mediaId: meme.media.id, title: meme.media.title } : {}),
                sound: sound.url,
                soundRate: String(sound.rate),
                soundMs: String(sound.ms ?? 0),
                soundBy: name,
                // Spoiler işaretli memenin sesi: yeni anlık / kesit de spoiler işaretli olur.
                ...(meme.hasSpoiler ? { soundSpoiler: "1" } : {}),
              },
            }}
            asChild
          >
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.useSound}>
                <Ionicons name="musical-notes" size={18} color={colors.accent} />
                <View style={styles.flex}>
                  <Text style={styles.useSoundTitle}>{t("memeDetail.useSound")}</Text>
                  <Text style={styles.useSoundSub}>{t("memeDetail.useSoundSub")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          </Link>
        ) : null}

        {meme.media ? (
          <Link href={{ pathname: "/media/[id]", params: { id: meme.media.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.media}>
                <Text style={styles.mediaTitle} numberOfLines={1}>
                  {meme.media.title}
                </Text>
                <Text style={styles.time}>{mediaTypeLabels()[meme.media.type]}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </View>
            </Pressable>
          </Link>
        ) : null}

        <CommunityComments targetType="meme" targetId={meme.id} ownerId={meme.user.id} />
      </ScrollView>
      <Modal
        visible={editing !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditing(null)}
      >
        {editing ? (
          <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
            <ScrollView
              contentContainerStyle={styles.editContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <View style={styles.editHeader}>
                <Text style={styles.editTitle}>{t("memeDetail.editTitle", { item: w.acc })}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.close")}
                  onPress={() => setEditing(null)}
                  hitSlop={10}
                >
                  <Ionicons name="close" size={26} color={colors.text} />
                </Pressable>
              </View>
              <MemeView meme={{ ...meme, topText: editing.top, bottomText: editing.bottom }} />
              <TextField
                placeholder={t("memeDetail.topText")}
                value={editing.top}
                onChangeText={(v) => setEditing({ ...editing, top: v })}
                maxLength={120}
              />
              {/* Kesitte alt yazı videonun üstüne binerdi (YouTube kuralı): yalnızca üstteki şerit yazısı. */}
              {sound?.clip ? null : (
                <TextField
                  placeholder={t("memeDetail.bottomText")}
                  value={editing.bottom}
                  onChangeText={(v) => setEditing({ ...editing, bottom: v })}
                  maxLength={120}
                />
              )}
              <MediaLinkPicker value={editing.media} onChange={(m) => setEditing({ ...editing, media: m })} />
              <View style={styles.editRow}>
                <Text style={styles.editLabel}>{t("memeDetail.spoiler")}</Text>
                <Switch
                  value={editing.spoiler}
                  onValueChange={(v) => setEditing({ ...editing, spoiler: v })}
                  trackColor={{ true: colors.accent }}
                />
              </View>
              <ErrorText>{editError}</ErrorText>
              <Button
                title={t("common.save")}
                loading={saving}
                onPress={async () => {
                  setSaving(true);
                  setEditError(null);
                  try {
                    const mediaChanged = (editing.media?.id ?? null) !== (meme.media?.id ?? null);
                    await updateMeme(
                      meme.id,
                      editing.top,
                      editing.bottom,
                      editing.spoiler,
                      mediaChanged ? (editing.media?.id ?? null) : undefined,
                    );
                    setMeme({
                      ...meme,
                      media: editing.media
                        ? { id: editing.media.id, type: editing.media.type, title: editing.media.title }
                        : null,
                      topText: editing.top.trim() || null,
                      bottomText: editing.bottom.trim() || null,
                      hasSpoiler: editing.spoiler,
                    });
                    setEditing(null);
                  } catch (e) {
                    setEditError(e instanceof Error ? e.message : t("memeDetail.saveFailed"));
                  } finally {
                    setSaving(false);
                  }
                }}
              />
            </ScrollView>
          </SafeAreaView>
        ) : null}
      </Modal>
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        targetType="meme"
        targetId={meme.id}
        title={t("memeDetail.reportTitle", { item: w.acc })}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 14 },
  spinner: { marginTop: 140 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 140 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 18 },
  useSound: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  useSoundTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  useSoundSub: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  ownActions: { flexDirection: "row", alignItems: "center", gap: 18 },
  editContent: { padding: 20, gap: 12 },
  editHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  editTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  editRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  editLabel: { color: colors.text, fontSize: 15, fontWeight: "700" },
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
