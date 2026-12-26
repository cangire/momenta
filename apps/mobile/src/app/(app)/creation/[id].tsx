import Ionicons from "@expo/vector-icons/Ionicons";
import { CREATION_MEDIA_TYPE, type Creation } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommunityComments } from "@/components/community-comments";
import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { ReactionButton } from "@/components/reaction-button";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import {
  deleteCreation,
  formatTrDate,
  getCreation,
  getPinnedCreation,
  isUpcoming,
  setCreationLike,
  setPinnedCreation,
} from "@/lib/community";
import { removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { CreationExtrasView } from "@/components/creation-extras";
import { AdminFeaturePanel } from "@/components/admin-feature-panel";
import { CreationPromoPanel } from "@/components/creation-promo";
import { CreationUpdates } from "@/components/creation-updates";
import { logCreationView } from "@/lib/creator";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { creationKindLabels, libraryStatusLabel } from "@/lib/labels";
import { shareLink } from "@/lib/share";

/** Bağlantının sitesi: "YouTube'da izle", "itch.io'da oyna" gibi düğme metni için. */
function linkLabel(url: string, kind: Creation["kind"]): string {
  const host = url
    .replace(/^https:\/\//, "")
    .split("/")[0]
    .replace(/^www\./, "");
  const verb = t(
    kind === "game"
      ? "creationDetail.verbPlay"
      : kind === "article" || kind === "book"
        ? "creationDetail.verbRead"
        : kind === "music"
          ? "creationDetail.verbListen"
          : "creationDetail.verbWatch",
  );
  const site = /youtu/.test(host)
    ? t("creationDetail.siteYoutube")
    : /vimeo/.test(host)
      ? t("creationDetail.siteVimeo")
      : /itch\.io/.test(host)
        ? t("creationDetail.siteItch")
        : /steam/.test(host)
          ? t("creationDetail.siteSteam")
          : /soundcloud/.test(host)
            ? t("creationDetail.siteSoundcloud")
            : /spotify/.test(host)
              ? t("creationDetail.siteSpotify")
              : /bandcamp/.test(host)
                ? t("creationDetail.siteBandcamp")
                : host;
  return t("creationDetail.linkTemplate", { site, verb });
}

/** Eser sayfası: kapak, üreticinin anlatımı, makale metni ya da bağlantı, beğeni, yorum ve eleştiriler. */
export default function CreationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [c, setC] = useState<Creation | null | undefined>(undefined);
  const [revealed, setRevealed] = useState(false);
  const [reporting, setReporting] = useState(false);
  // Düzenlemeden dönünce galeri / ekip de yenilensin.
  const [version, setVersion] = useState(0);
  // Profile sabitlenen eser bu mu (yalnızca sahibine düğme gösterilir).
  const [pin, setPin] = useState<{ id: string; pinned: boolean } | null>(null);
  const myId = session?.user.id;

  // Düzenlemeden dönünce de yenilensin.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getCreation(id)
        .then((x) => {
          if (cancelled) return;
          setC(x);
          setVersion((v) => v + 1);
          // Görüntülenme (kendi eserin sayılmaz; kişi başı günde bir).
          if (x) logCreationView(x.id);
        })
        .catch(() => !cancelled && setC(null));
      if (myId) getPinnedCreation(myId).then((p) => !cancelled && setPin({ id, pinned: p === id }));
      return () => {
        cancelled = true;
      };
    }, [id, myId]),
  );

  if (c === undefined) return <ActivityIndicator color={colors.accent} style={styles.spinner} />;
  if (c === null) return <Text style={styles.empty}>{t("creationDetail.removed")}</Text>;

  const mine = c.user.id === session?.user.id;
  const pinned = pin?.id === c.id && pin.pinned;
  const name = c.user.displayName ?? c.user.username;
  const hidden = c.hasSpoiler && !revealed;

  async function toggleLike() {
    tap();
    if (!c) return;
    const liked = !c.likedByMe;
    setC({ ...c, likedByMe: liked, likeCount: c.likeCount + (liked ? 1 : -1) });
    try {
      await setCreationLike(c.id, liked);
    } catch {
      setC(c);
    }
  }

  /** İzleyeceğim / Okuyacağım / Oynayacağım / Dinleyeceğim: ekle ya da çıkar (çıkış günü takvimde). */
  async function toggleList() {
    if (!c?.mediaId || !session) return;
    const prev = c;
    const adding = !c.myStatus;
    setC({ ...c, myStatus: adding ? "planned" : null });
    try {
      if (adding) await saveLibraryEntry(session.user.id, c.mediaId, { status: "planned", rating: null });
      else await removeLibraryEntry(session.user.id, c.mediaId);
    } catch {
      setC(prev);
      Alert.alert(t("creationDetail.saveFailed"), t("creationDetail.tryAgain"));
    }
  }

  async function togglePin() {
    if (!c || !session) return;
    const next = !pinned;
    tap();
    setPin({ id: c.id, pinned: next });
    try {
      await setPinnedCreation(session.user.id, next ? c.id : null);
      if (next) Alert.alert(t("creationDetail.pinnedTitle"), t("creationDetail.pinnedBody"));
    } catch {
      setPin({ id: c.id, pinned: !next });
      Alert.alert(t("creationDetail.saveFailed"), t("creationDetail.tryAgain"));
    }
  }

  function remove() {
    Alert.alert(t("creationDetail.deleteTitle"), t("creationDetail.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteCreation(id);
            router.back();
          } catch {
            Alert.alert(t("creationDetail.deleteFailed"), t("creationDetail.tryAgain"));
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {c.coverUrl ? <Image source={c.coverUrl} style={styles.cover} contentFit="cover" /> : null}
        <Text style={styles.kind}>{creationKindLabels()[c.kind]}</Text>
        <Text style={styles.title}>{c.title}</Text>

        <Link href={{ pathname: "/user/[username]", params: { username: c.user.username } }} asChild>
          <Pressable>
            <View style={styles.byline}>
              <PersonAvatar name={name} photoUrl={c.user.avatarUrl} size={32} />
              <View style={styles.flex}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.time}>{timeAgoTr(c.createdAt)}</Text>
              </View>
            </View>
          </Pressable>
        </Link>

        {c.releaseDate ? (
          <View style={styles.release}>
            <Ionicons
              name={isUpcoming(c.releaseDate) ? "rocket-outline" : "calendar-outline"}
              size={16}
              color={colors.accent}
            />
            <Text style={styles.releaseText}>
              {isUpcoming(c.releaseDate) ? t("creationDetail.releaseUpcoming") : t("creationDetail.releaseOut")}
              {formatTrDate(c.releaseDate)}
            </Text>
          </View>
        ) : null}

        {c.mediaId && !mine ? (
          <Pressable onPress={toggleList} style={[styles.listBtn, c.myStatus && styles.listBtnOn]}>
            <Ionicons name={c.myStatus ? "checkmark" : "add"} size={18} color={colors.text} />
            <Text style={styles.listText}>
              {libraryStatusLabel(CREATION_MEDIA_TYPE[c.kind], c.myStatus ?? "planned")}
              {!c.myStatus && isUpcoming(c.releaseDate) ? t("creationDetail.notifyOnRelease") : ""}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.about}>
          <Text style={styles.aboutLabel}>{t("creationDetail.aboutLabel")}</Text>
          <Text style={styles.desc}>{c.description}</Text>
        </View>

        {hidden ? (
          <Pressable style={styles.spoiler} onPress={() => setRevealed(true)}>
            <Ionicons name="eye-off-outline" size={18} color={colors.text} />
            <Text style={styles.spoilerText}>{t("creationDetail.spoilerTap")}</Text>
          </Pressable>
        ) : (
          <>
            {c.body ? <Text style={styles.body}>{c.body}</Text> : null}
            {c.linkUrl ? (
              <Pressable style={styles.link} onPress={() => Linking.openURL(c.linkUrl!)}>
                <Ionicons name="open-outline" size={18} color={colors.text} />
                <Text style={styles.linkText}>{linkLabel(c.linkUrl, c.kind)}</Text>
              </Pressable>
            ) : null}
            <CreationExtrasView creationId={c.id} version={version} />
          </>
        )}

        <View style={styles.actions}>
          <ReactionButton
            effect="like"
            active={c.likedByMe}
            icon={c.likedByMe ? "heart" : "heart-outline"}
            size={22}
            color={c.likedByMe ? colors.danger : colors.text}
            onPress={toggleLike}
            style={styles.action}
            hitSlop={8}
            accessibilityLabel={t("common.a11y.like")}
            accessibilityValue={{ text: String(c.likeCount) }}
          >
            <Text style={styles.actionText}>{c.likeCount}</Text>
          </ReactionButton>
          <Pressable
            onPress={() => shareLink("creation", c.id, t("share.creationText", { title: c.title, author: name }))}
            style={styles.action}
            hitSlop={8}
            accessibilityLabel={t("share.action")}
          >
            <Ionicons name="share-outline" size={21} color={colors.text} />
          </Pressable>
          <View style={styles.flex} />
          {mine ? (
            <View style={styles.ownActions}>
              <ReactionButton
                effect="pin"
                active={pinned}
                icon={pinned ? "pin" : "pin-outline"}
                size={20}
                color={pinned ? colors.accent : colors.text}
                onPress={togglePin}
                hitSlop={8}
                accessibilityLabel={pinned ? t("creationDetail.unpin") : t("creationDetail.pin")}
              />
              <Link href={{ pathname: "/creation-new", params: { id: c.id } }} asChild>
                <Pressable hitSlop={8} accessibilityLabel={t("common.edit")}>
                  <Ionicons name="create-outline" size={21} color={colors.text} />
                </Pressable>
              </Link>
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

        <CreationUpdates creationId={c.id} mine={mine} />

        {mine ? <CreationPromoPanel creationId={c.id} title={c.title} /> : null}
        <AdminFeaturePanel creationId={c.id} />

        <CommunityComments targetType="creation" targetId={c.id} ownerId={c.user.id} />
      </ScrollView>
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        targetType="creation"
        targetId={c.id}
        title={t("creationDetail.reportTitle")}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 60, gap: 14 },
  spinner: { marginTop: 140 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 140 },
  cover: { width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: colors.surface },
  kind: { color: colors.accent, fontSize: 13, fontWeight: "800" },
  title: { color: colors.text, fontSize: 24, fontFamily: fonts.display, marginTop: -8 },
  byline: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  release: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: -4 },
  releaseText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  listBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    paddingVertical: 11,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  listBtnOn: { backgroundColor: colors.accentFill },
  listText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  about: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 4 },
  aboutLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "800" },
  desc: { color: colors.textSoft, fontSize: 15, lineHeight: 22 },
  body: { color: colors.text, fontSize: 16, lineHeight: 25 },
  spoiler: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.danger,
  },
  spoilerText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.accentFill,
    borderRadius: 12,
    paddingVertical: 12,
  },
  linkText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  ownActions: { flexDirection: "row", alignItems: "center", gap: 18 },
  actions: { flexDirection: "row", alignItems: "center", gap: 18 },
  action: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
