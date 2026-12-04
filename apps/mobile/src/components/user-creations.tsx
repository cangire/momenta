import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";

import { ActionMenu, type ActionItem } from "@/components/action-menu";
import { CommunityTile, entryKey, mergeEntries, type CommunityEntry } from "@/components/community-tile";
import { colors } from "@/constants/colors";
import { deleteCreation, getCreations, getPinnedCreation, setPinnedCreation } from "@/lib/community";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { deleteMeme, getMemes, MEME_WORDS, memeKind } from "@/lib/memes";
import { shareLink } from "@/lib/share";
import { useAuth } from "@/providers/auth-provider";

/**
 * Profilde "Sizden gelenler", iki ayrı bölüm: önce eserler (daha önemli, büyük kutucuk), sonra anlık / kesit /
 * GIF'ler. Boş bölüm görünmez. Kutucuğa basılı tutunca menü: paylaş; kendi eserinde sabitle, düzenle, sil; kendi
 * anlığında sil.
 */
export function UserCreations({ userId, title }: { userId: string; title: string }) {
  const { session } = useAuth();
  const own = session?.user.id === userId;
  const [data, setData] = useState<{
    creations: CommunityEntry[];
    memes: CommunityEntry[];
    pinned: string | null;
  } | null>(null);
  const [menu, setMenu] = useState<CommunityEntry | null>(null);
  // Menüden bir şey değişince (sabitleme, silme) yeniden yükle.
  const [version, setVersion] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([getCreations({ userId }), getMemes({ userId }), getPinnedCreation(userId).catch(() => null)])
        .then(([cs, ms, pinned]) => {
          if (cancelled) return;
          // Sabitlenen eser şeridin başında.
          const creations = mergeEntries(cs, []).sort(
            (a, b) => Number(isPinned(b, pinned)) - Number(isPinned(a, pinned)),
          );
          setData({ creations, memes: mergeEntries([], ms), pinned });
        })
        .catch(() => !cancelled && setData({ creations: [], memes: [], pinned: null }));
      return () => {
        cancelled = true;
      };
      // version: menüden değişiklik olunca yeniden yüklemek için.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, version]),
  );

  if (!data) return null;
  const reload = () => setVersion((v) => v + 1);

  function confirmDelete(title: string, body: string, run: () => Promise<void>) {
    Alert.alert(title, body, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          run()
            .then(reload)
            .catch(() => Alert.alert(t("creationDetail.deleteFailed"), t("creationDetail.tryAgain"))),
      },
    ]);
  }

  function itemsFor(e: CommunityEntry): ActionItem[] {
    if (e.kind === "creation") {
      const c = e.c;
      const author = c.user.displayName ?? c.user.username;
      const share: ActionItem = {
        label: t("share.action"),
        icon: "share-outline",
        onPress: () => shareLink("creation", c.id, t("share.creationText", { title: c.title, author })),
      };
      if (!own) return [share];
      const pinned = isPinned(e, data?.pinned ?? null);
      return [
        {
          label: pinned ? t("creationDetail.unpin") : t("creationDetail.pin"),
          icon: pinned ? "pin" : "pin-outline",
          onPress: () => {
            tap();
            setPinnedCreation(userId, pinned ? null : c.id)
              .then(reload)
              .catch(() => Alert.alert(t("creationDetail.saveFailed"), t("creationDetail.tryAgain")));
          },
        },
        share,
        {
          label: t("common.edit"),
          icon: "create-outline",
          onPress: () => router.push({ pathname: "/creation-new", params: { id: c.id } }),
        },
        {
          label: t("common.delete"),
          icon: "trash-outline",
          destructive: true,
          onPress: () =>
            confirmDelete(t("creationDetail.deleteTitle"), t("creationDetail.deleteBody"), () => deleteCreation(c.id)),
        },
      ];
    }
    const m = e.m;
    const w = MEME_WORDS[memeKind(m)];
    const author = m.user.displayName ?? m.user.username;
    const items: ActionItem[] = [
      {
        label: t("share.action"),
        icon: "share-outline",
        onPress: () => shareLink("meme", m.id, t("share.memeText", { author })),
      },
    ];
    // Aynı sahneden birden çok paylaşım tek kutuda: hangisinin silineceği belirsiz, silme sayfadan.
    if (own && e.count === 1) {
      items.push({
        label: t("common.delete"),
        icon: "trash-outline",
        destructive: true,
        onPress: () =>
          confirmDelete(t("memeDetail.deleteTitle", { item: w.acc }), t("memeDetail.deleteBody"), () =>
            deleteMeme(m.id),
          ),
      });
    }
    return items;
  }

  const menuTitle = menu
    ? menu.kind === "creation"
      ? menu.c.title
      : menu.m.topText || menu.m.bottomText || MEME_WORDS[memeKind(menu.m)].one
    : null;

  return (
    <>
      <Shelf title={title} entries={data.creations} tile={140} pinned={data.pinned} onLongPress={setMenu} />
      <Shelf title={t("profile.moments")} entries={data.memes} tile={96} pinned={null} onLongPress={setMenu} />
      <ActionMenu title={menuTitle} items={menu ? itemsFor(menu) : []} onClose={() => setMenu(null)} />
    </>
  );
}

const isPinned = (e: CommunityEntry, pinned: string | null) => !!pinned && e.kind === "creation" && e.c.id === pinned;

function Shelf({
  title,
  entries,
  tile,
  pinned,
  onLongPress,
}: {
  title: string;
  entries: CommunityEntry[];
  tile: number;
  pinned: string | null;
  onLongPress: (e: CommunityEntry) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.title}>
        {title} <Text style={styles.count}>{entries.length}</Text>
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {entries.map((e) =>
          isPinned(e, pinned) ? (
            <View key={entryKey(e)} style={styles.featured}>
              <View style={styles.pinLabel}>
                <Ionicons name="pin" size={12} color={colors.accent} />
                <Text style={styles.pinText}>{t("profile.pinned")}</Text>
              </View>
              <CommunityTile entry={e} width={Math.round(tile * 1.35)} onLongPress={() => onLongPress(e)} />
            </View>
          ) : (
            <CommunityTile key={entryKey(e)} entry={e} width={tile} onLongPress={() => onLongPress(e)} />
          ),
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 24, gap: 10 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800" },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  row: { gap: 10, alignItems: "flex-end" },
  featured: { gap: 4 },
  pinLabel: { flexDirection: "row", alignItems: "center", gap: 4 },
  pinText: { color: colors.accent, fontSize: 12, fontWeight: "800" },
});
