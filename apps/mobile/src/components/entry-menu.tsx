import { type Creation, type Meme } from "@momenta/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";

import { ActionMenu, type ActionItem } from "@/components/action-menu";
import { type CommunityEntry } from "@/components/community-tile";
import { deleteCreation, getPinnedCreation, setPinnedCreation } from "@/lib/community";
import { tap } from "@/lib/haptics";
import { klipyRemixParams } from "@/lib/gif-remix";
import { t } from "@/lib/i18n";
import { deleteMeme, isMemeStarred, MEME_WORDS, memeKind, setMemeStar } from "@/lib/memes";
import { shareLink } from "@/lib/share";
import { trackEvent } from "@/lib/usage";
import { useAuth } from "@/providers/auth-provider";

/** Menünün hedefi: eser ya da anlık / kesit / GIF (single: aynı sahneden tek paylaşım mı, silme için). */
export type MenuTarget = { kind: "creation"; c: Creation } | { kind: "meme"; m: Meme; single: boolean };

export const entryTarget = (e: CommunityEntry): MenuTarget =>
  e.kind === "creation" ? { kind: "creation", c: e.c } : { kind: "meme", m: e.m, single: e.count === 1 };

/**
 * Basılı tutunca açılan menü (sayfaya girmeden):
 * - Eser: kendi eserinde Profiline sabitle / kaldır, Düzenle, Sil; herkese Paylaş.
 * - Anlık / kesit / GIF: Yıldızla, Sen de yap, Paylaş; kendininse Düzenle, Sil.
 * `open(target)` ile açılır; `menu` öğesi ekrana konur. Değişiklik olunca `onChanged` çağrılır.
 */
export function useEntryMenu(onChanged?: () => void) {
  const { session } = useAuth();
  const myId = session?.user.id;
  // state: hedef + sonradan gelen durum (yıldızlı mı / sabitli mi; bilinmiyorsa null).
  const [state, setState] = useState<{ target: MenuTarget; flag: boolean | null } | null>(null);

  function open(target: MenuTarget) {
    trackEvent(`action:menu.${target.kind}`);
    setState({ target, flag: null });
    const done = (flag: boolean) => setState((cur) => (cur && cur.target === target ? { ...cur, flag } : cur));
    if (target.kind === "meme") isMemeStarred(target.m.id).then(done);
    else if (myId && target.c.user.id === myId) getPinnedCreation(myId).then((p) => done(p === target.c.id));
  }

  function confirmDelete(title: string, body: string, run: () => Promise<void>) {
    Alert.alert(title, body, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          run()
            .then(() => onChanged?.())
            .catch(() => Alert.alert(t("creationDetail.deleteFailed"), t("creationDetail.tryAgain"))),
      },
    ]);
  }

  function items(): ActionItem[] {
    if (!state) return [];
    const { target, flag } = state;
    if (target.kind === "creation") {
      const c = target.c;
      const own = c.user.id === myId;
      const share: ActionItem = {
        label: t("share.action"),
        icon: "share-outline",
        onPress: () =>
          shareLink(
            "creation",
            c.id,
            t("share.creationText", { title: c.title, author: c.user.displayName ?? c.user.username }),
          ),
      };
      if (!own) return [share];
      const pinned = flag === true;
      return [
        {
          label: pinned ? t("creationDetail.unpin") : t("creationDetail.pin"),
          icon: pinned ? "pin" : "pin-outline",
          onPress: () => {
            if (!myId) return;
            tap();
            setPinnedCreation(myId, pinned ? null : c.id)
              .then(() => onChanged?.())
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
    const m = target.m;
    const own = m.user.id === myId;
    const w = MEME_WORDS[memeKind(m)];
    const starred = flag === true;
    const list: ActionItem[] = [
      {
        label: starred ? t("memeDetail.starred") : t("memeDetail.star"),
        icon: starred ? "star" : "star-outline",
        onPress: () => {
          tap();
          setMemeStar(m.id, !starred).catch(() =>
            Alert.alert(t("creationDetail.saveFailed"), t("creationDetail.tryAgain")),
          );
        },
      },
      {
        label: t("memeDetail.makeYours"),
        icon: "color-wand-outline",
        onPress: () =>
          router.push({
            pathname: "/meme-new",
            params: {
              ...(m.media ? { mediaId: m.media.id, title: m.media.title } : {}),
              ...(m.isClip ? { mode: m.media ? "dub" : "own" } : {}),
              ...(klipyRemixParams(m) ?? {}),
            },
          }),
      },
      {
        label: t("share.action"),
        icon: "share-outline",
        onPress: () => shareLink("meme", m.id, t("share.memeText", { author: m.user.displayName ?? m.user.username })),
      },
    ];
    if (own) {
      list.push({
        label: t("common.edit"),
        icon: "create-outline",
        onPress: () => router.push({ pathname: "/meme/[id]", params: { id: m.id, edit: "1" } }),
      });
      // Aynı sahneden birden çok paylaşım tek kutudaysa hangisinin silineceği belirsiz: silme sayfadan.
      if (target.single) {
        list.push({
          label: t("common.delete"),
          icon: "trash-outline",
          destructive: true,
          onPress: () =>
            confirmDelete(t("memeDetail.deleteTitle", { item: w.acc }), t("memeDetail.deleteBody"), () =>
              deleteMeme(m.id),
            ),
        });
      }
    }
    return list;
  }

  const title = state
    ? state.target.kind === "creation"
      ? state.target.c.title
      : state.target.m.topText || state.target.m.bottomText || MEME_WORDS[memeKind(state.target.m)].one
    : null;

  const menu = <ActionMenu title={title} items={items()} onClose={() => setState(null)} />;
  return { open, menu };
}
