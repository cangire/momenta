import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { ReactionButton } from "@/components/reaction-button";
import { listPerf } from "@/lib/list-perf";
import type { ListEntry, ListSummary } from "@momenta/shared";
import { Link, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useMediaMenu } from "@/components/media-menu";
import { ListCover } from "@/components/list-card";
import { RecommendButton } from "@/components/recommend-button";
import { RatingPicker } from "@/components/rating-picker";
import { MediaRow } from "@/components/media-row";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { MediaSearchSheet } from "@/components/media-link-picker";
import { SongExportSheet } from "@/components/song-export-sheet";
import { SongPasteSheet } from "@/components/song-paste-sheet";
import { ShareListSheet } from "@/components/share-list-sheet";
import {
  addToList,
  copyList,
  getList,
  getListExtras,
  rateList,
  removeFromList,
  saveOrder,
  setItemNote,
  setLiked,
  type ListExtras,
} from "@/lib/lists";
import { isPlaylist, songCount } from "@/lib/playlist";
import { useAuth } from "@/providers/auth-provider";
import { formatNumber, t } from "@/lib/i18n";
import { plannedLabel } from "@/lib/labels";
import { addToPlanned } from "@/lib/library";
import { logError } from "@/lib/report-error";
import { shareUrl } from "@/lib/share";

/** Liste sayfası: kolaj, sahibi, açıklama, beğen/paylaş; sahibi için sıralama, not ve çıkarma. */
export default function ListScreen() {
  const media = useMediaMenu();
  const { id, add, music } = useLocalSearchParams<{ id: string; add?: string; music?: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const [data, setData] = useState<{ id: string; summary: ListSummary; entries: ListEntry[] } | null | undefined>();
  const [editing, setEditing] = useState(false);
  // Yeni oluşturulan listede içerik seçme penceresi hemen açılır (list-edit → ?add=1).
  const [adding, setAdding] = useState(add === "1");
  const [exporting, setExporting] = useState(false);
  const [pasting, setPasting] = useState(false);
  // Çalma listesinde arama yalnızca müzikte; pencereden kapatılabilir.
  const [onlyMusic, setOnlyMusic] = useState(true);
  const [sharingWith, setSharingWith] = useState(false);
  // Arama penceresinde eklenenler (pencere açıkken işaretli görünsün).
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  // Puan ve kopya bilgisi ayrı gelir: gelmezse liste yine açılır.
  const [extras, setExtras] = useState<(ListExtras & { id: string }) | null>(null);
  const [rating, setRating] = useState(false);
  const [copying, setCopying] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getListExtras(id)
      .then((x) => !cancelled && setExtras(x && { id, ...x }))
      .catch((e) => logError(e, "list.extras"));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Düzenleme ekranından dönünce tazelensin.
  const reload = useCallback(() => {
    let cancelled = false;
    getList(id)
      .then((r) => !cancelled && setData(r ? { id, ...r } : null))
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
  }, [id]);
  useFocusEffect(reload);

  const current = data && data.id === id ? data : data === null ? null : undefined;
  if (current === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (current === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("list.notFound")}</Text>
      </View>
    );
  }

  const { summary: l, entries } = current;
  const mine = l.owner.id === myId;
  const playlist = isPlaylist(entries) || (entries.length === 0 && music === "1");
  const songs = songCount(entries);
  const ownerName = l.owner.displayName ?? l.owner.username;

  const update = (entriesNext: ListEntry[], summaryPatch: Partial<ListSummary> = {}) =>
    setData({ id, summary: { ...l, ...summaryPatch }, entries: entriesNext });

  async function like() {
    if (!myId || mine) return;
    const next = !l.likedByMe;
    update(entries, { likedByMe: next, likeCount: l.likeCount + (next ? 1 : -1) });
    try {
      await setLiked(l.id, myId, next);
    } catch {
      update(entries, { likedByMe: !next, likeCount: l.likeCount });
    }
  }

  const extra = extras?.id === id ? extras : null;
  const myRating = extra?.myRating ?? null;

  async function rate(value: number | null) {
    const before = extra;
    setError(null);
    setExtras({
      ...(extra ?? { id, average: null, ratingCount: 0, myCopy: null, source: null }),
      myRating: value,
    });
    try {
      await rateList(l.id, value);
      const fresh = await getListExtras(l.id).catch(() => null);
      if (fresh) setExtras({ id, ...fresh });
    } catch {
      setExtras(before);
      setError(t("list.rateFailed"));
    }
  }

  const later = plannedLabel(entries.map((e) => e.media.type));

  function addAll() {
    if (!myId) return;
    Alert.alert(later, t("list.addAllConfirm", { count: entries.length, status: later }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("list.addAllDo"),
        onPress: async () => {
          setError(null);
          try {
            const ids = entries.map((e) => e.media.id);
            const count = await addToPlanned(myId, ids);
            Alert.alert(count ? t("search.pick.saved", { count }) : t("list.addAllNone"));
          } catch {
            setError(t("list.addAllFailed"));
          }
        },
      },
    ]);
  }

  async function copy() {
    setCopying(true);
    setError(null);
    try {
      const copyId = await copyList(l.id);
      setExtras((x) => x && { ...x, myCopy: copyId });
      router.push({ pathname: "/list/[id]", params: { id: copyId } });
    } catch {
      setError(t("list.copyFailed"));
    } finally {
      setCopying(false);
    }
  }

  async function share() {
    const url = shareUrl("list", l.id);
    const preview = entries
      .slice(0, 5)
      .map((e, i) => `${i + 1}. ${e.media.title}`)
      .join("\n");
    await Share.share({
      message: `${t("list.shareTitle", { title: l.title, owner: ownerName })}\n\n${preview}${entries.length > 5 ? "\n…" : ""}\n\n${url}`,
    });
  }

  async function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= entries.length) return;
    const next = [...entries];
    [next[index], next[target]] = [next[target], next[index]];
    update(next.map((e, i) => ({ ...e, position: i })));
    try {
      await saveOrder(
        l.id,
        next.map((e) => e.media.id),
      );
    } catch {
      setError(t("list.orderFailed"));
    }
  }

  async function remove(mediaId: string) {
    const next = entries.filter((e) => e.media.id !== mediaId);
    update(next, { itemCount: next.length });
    try {
      await removeFromList(l.id, mediaId);
    } catch {
      setError(t("list.removeFailed"));
    }
  }

  async function saveNote(mediaId: string, note: string) {
    try {
      await setItemNote(l.id, mediaId, note);
    } catch {
      setError(t("list.noteFailed"));
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerf}
        data={entries}
        keyExtractor={(e) => e.media.id}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.top}>
              <ListCover covers={l.covers} size={120} />
              <View style={styles.flex}>
                <Text style={styles.title}>{l.title}</Text>
                <Link href={{ pathname: "/user/[username]", params: { username: l.owner.username } }} asChild>
                  <Pressable style={styles.owner} hitSlop={4}>
                    <PersonAvatar name={ownerName} photoUrl={l.owner.avatarUrl} size={22} />
                    <Text style={styles.ownerName}>{ownerName}</Text>
                  </Pressable>
                </Link>
                <Text style={styles.muted}>
                  {t("list.itemCount", { count: l.itemCount })}
                  {l.likeCount ? ` · ♥ ${l.likeCount}` : ""}
                  {extra?.average ? ` · ★ ${formatNumber(extra.average)} (${extra.ratingCount})` : ""}
                  {l.isPublic ? "" : ` · ${t("list.private")}`}
                </Text>
              </View>
            </View>
            {l.description ? <Text style={styles.description}>{l.description}</Text> : null}

            {mine && extra?.source ? (
              <Link href={{ pathname: "/list/[id]", params: { id: extra.source.id } }} asChild>
                <Pressable hitSlop={6} accessibilityRole="link">
                  <Text style={styles.source}>{t("list.copiedFrom", extra.source)}</Text>
                </Pressable>
              </Link>
            ) : null}

            <View style={styles.actions}>
              {mine ? (
                <>
                  <Pressable onPress={() => setEditing((v) => !v)} style={[styles.action, editing && styles.actionOn]}>
                    <Ionicons name={editing ? "checkmark" : "reorder-three"} size={16} color={colors.text} />
                    <Text style={styles.actionText}>{editing ? t("common.done") : t("common.edit")}</Text>
                  </Pressable>
                  <Pressable onPress={() => setAdding(true)} style={styles.action}>
                    <Ionicons name="add" size={16} color={colors.text} />
                    <Text style={styles.actionText}>{t(playlist ? "list.addSongs" : "list.addContent")}</Text>
                  </Pressable>
                  {playlist ? (
                    <Pressable onPress={() => setPasting(true)} style={styles.action}>
                      <Ionicons name="clipboard-outline" size={16} color={colors.text} />
                      <Text style={styles.actionText}>{t("list.pasteSongs")}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => router.push({ pathname: "/list-edit", params: { id: l.id } })}
                    style={styles.action}
                  >
                    <Ionicons name="create-outline" size={16} color={colors.text} />
                    <Text style={styles.actionText}>{t("list.info")}</Text>
                  </Pressable>
                  <Pressable onPress={() => setSharingWith(true)} style={styles.action}>
                    <Ionicons name="person-add-outline" size={16} color={colors.text} />
                    <Text style={styles.actionText}>{t("list.shareWithPeople")}</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <ReactionButton
                    effect="like"
                    active={l.likedByMe}
                    icon={l.likedByMe ? "heart" : "heart-outline"}
                    size={16}
                    color={colors.text}
                    onPress={like}
                    style={[styles.action, l.likedByMe && styles.actionOn]}
                  >
                    <Text style={styles.actionText}>{l.likedByMe ? t("list.liked") : t("list.like")}</Text>
                  </ReactionButton>
                  <Pressable
                    onPress={() => setRating((v) => !v)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: rating }}
                    style={[styles.action, myRating !== null && styles.actionOn]}
                  >
                    <Ionicons name={myRating !== null ? "star" : "star-outline"} size={16} color={colors.text} />
                    <Text style={styles.actionText}>
                      {myRating !== null ? t("list.rated", { rating: myRating }) : t("list.rate")}
                    </Text>
                  </Pressable>
                  <Pressable onPress={copy} disabled={copying} accessibilityRole="button" style={styles.action}>
                    <Ionicons name={extra?.myCopy ? "checkmark" : "duplicate-outline"} size={16} color={colors.text} />
                    <Text style={styles.actionText}>{t(extra?.myCopy ? "list.openCopy" : "list.copy")}</Text>
                  </Pressable>
                </>
              )}
              {entries.length > 0 ? (
                <Pressable onPress={addAll} accessibilityRole="button" style={styles.action}>
                  <Ionicons name="bookmark-outline" size={16} color={colors.text} />
                  <Text style={styles.actionText}>{t("list.addAll", { status: later })}</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => router.push({ pathname: "/group-new", params: { listId: l.id, title: l.title } })}
                style={styles.action}
              >
                <Ionicons name="chatbubbles-outline" size={16} color={colors.text} />
                <Text style={styles.actionText}>{t("list.groupChat")}</Text>
              </Pressable>
              {songs > 0 ? (
                <Pressable onPress={() => setExporting(true)} style={styles.action}>
                  <Ionicons name="musical-notes-outline" size={16} color={colors.text} />
                  <Text style={styles.actionText}>{t("list.exportSongs")}</Text>
                </Pressable>
              ) : null}
              {l.isPublic ? (
                <Pressable onPress={share} style={styles.action}>
                  <Ionicons name="share-outline" size={16} color={colors.text} />
                  <Text style={styles.actionText}>{t("common.share")}</Text>
                </Pressable>
              ) : null}
            </View>
            {rating && !mine ? (
              <View style={styles.ratingBox}>
                <RatingPicker value={myRating} onChange={rate} />
                <Text style={styles.muted}>{t("list.rateHint")}</Text>
              </View>
            ) : null}
            {l.isPublic ? <RecommendButton listId={l.id} title={l.title} label={t("list.sendToFriend")} /> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {entries.length === 0 ? (
              <Text style={styles.empty}>
                {mine ? t(playlist ? "list.emptyPlaylist" : "list.emptyMine") : t("list.empty")}
              </Text>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item, index }) => (
          <View>
            <View style={styles.row}>
              <Text style={styles.position}>{index + 1}</Text>
              <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
                <Pressable
                  style={styles.flex}
                  disabled={editing}
                  onLongPress={() =>
                    media.open({
                      id: item.media.id,
                      type: item.media.type,
                      title: item.media.title,
                      ytKind: item.media.ytKind,
                    })
                  }
                  delayLongPress={350}
                >
                  <MediaRow item={item.media} />
                </Pressable>
              </Link>
              {editing ? (
                <View style={styles.tools}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.a11y.moveUp")}
                    onPress={() => move(index, -1)}
                    disabled={index === 0}
                    hitSlop={6}
                  >
                    <Ionicons name="chevron-up" size={20} color={index === 0 ? colors.border : colors.textSoft} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.a11y.moveDown")}
                    onPress={() => move(index, 1)}
                    disabled={index === entries.length - 1}
                    hitSlop={6}
                  >
                    <Ionicons
                      name="chevron-down"
                      size={20}
                      color={index === entries.length - 1 ? colors.border : colors.textSoft}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.a11y.remove")}
                    onPress={() => remove(item.media.id)}
                    hitSlop={6}
                  >
                    <Ionicons name="close-circle" size={20} color={colors.danger} />
                  </Pressable>
                </View>
              ) : null}
            </View>
            {editing ? (
              <TextInput
                style={styles.noteInput}
                placeholder={t("list.notePlaceholder")}
                placeholderTextColor={colors.textMuted}
                defaultValue={item.note ?? ""}
                maxLength={280}
                onEndEditing={(e) => saveNote(item.media.id, e.nativeEvent.text)}
              />
            ) : item.note ? (
              <Text style={styles.note}>“{item.note}”</Text>
            ) : null}
          </View>
        )}
      />
      {adding && mine ? (
        <MediaSearchSheet
          title={t(playlist ? "list.addSongs" : "list.addToList")}
          types={playlist && onlyMusic ? ["music"] : undefined}
          toggle={playlist ? { label: t("list.onlyMusic"), value: onlyMusic, onChange: setOnlyMusic } : undefined}
          picked={new Set([...entries.map((e) => e.media.id), ...added])}
          onPick={async (m) => {
            const inList = entries.some((e) => e.media.id === m.id) || added.has(m.id);
            try {
              if (inList) {
                await removeFromList(l.id, m.id);
                setAdded((prev) => {
                  const next = new Set(prev);
                  next.delete(m.id);
                  return next;
                });
                update(entries.filter((e) => e.media.id !== m.id));
              } else {
                await addToList(l.id, m.id);
                setAdded((prev) => new Set(prev).add(m.id));
              }
            } catch {
              setError(t("list.addFailed"));
            }
          }}
          onClose={() => {
            setAdding(false);
            setAdded(new Set());
            reload();
          }}
        />
      ) : null}
      {exporting ? <SongExportSheet entries={entries} onClose={() => setExporting(false)} /> : null}
      {pasting && mine ? (
        <SongPasteSheet
          listId={l.id}
          inList={new Set(entries.map((e) => e.media.id))}
          onClose={(addedAny) => {
            setPasting(false);
            if (addedAny) reload();
          }}
        />
      ) : null}
      {sharingWith && mine && myId ? (
        <ShareListSheet listId={l.id} myId={myId} isPublic={l.isPublic} onClose={() => setSharingWith(false)} />
      ) : null}
      {media.menu}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  header: { gap: 14, marginBottom: 8 },
  top: { flexDirection: "row", gap: 16, alignItems: "center" },
  flex: { flex: 1, gap: 6 },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  owner: { flexDirection: "row", alignItems: "center", gap: 6 },
  ownerName: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 13 },
  description: { color: colors.textSoft, fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  actionOn: { backgroundColor: colors.accentFill },
  ratingBox: { gap: 8 },
  source: { color: colors.textSoft, fontSize: 13, textDecorationLine: "underline" },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  error: { color: colors.danger, fontSize: 13 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 20 },
  separator: { height: 1, backgroundColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  position: { color: colors.textMuted, fontSize: 14, fontWeight: "800", width: 22, textAlign: "right" },
  tools: { gap: 6, alignItems: "center" },
  note: { color: colors.textSoft, fontSize: 13, fontStyle: "italic", marginLeft: 32, marginBottom: 10 },
  noteInput: {
    marginLeft: 32,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: 10,
    color: colors.text,
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
});
