import { useEffect, useState } from "react";

import type { useConfirmMenu } from "@/components/confirm-menu";
import { t } from "@/lib/i18n";
import { isMessagingRestricted } from "@/lib/message-reports";
import {
  getReactions,
  groupReactions,
  reactToMessage,
  reactionKey,
  subscribeReactions,
  withReaction,
  withoutReaction,
  type MessageReaction,
  type ReactionValue,
} from "@/lib/message-reactions";
import { logError } from "@/lib/report-error";

/**
 * Sohbetteki mesajların tepkileri (kişi ve grup sohbetinde aynı): yükler, canlı günceller, basınca hemen gösterir.
 * `ids`: grup sohbetinde grup, kişi sohbetinde aradaki öneriler. `nameOf`: tepki verenin görünen adı.
 */
export function useMessageReactions({
  group,
  ids,
  myId,
  nameOf,
  menu,
}: {
  group: boolean;
  ids: string[];
  myId: string | undefined;
  nameOf: (userId: string) => string;
  menu: Pick<ReturnType<typeof useConfirmMenu>, "openItems" | "openWho">;
}) {
  const [all, setAll] = useState<MessageReaction[]>([]);
  /** Çıkartma seçicinin açıldığı mesaj. */
  const [stickerFor, setStickerFor] = useState<string | null>(null);
  const key = ids.join(",");

  useEffect(() => {
    if (!key) return;
    let active = true;
    const removed = new Set<string>();
    // Yüklenirken gelenler kaçmasın diye önce dinlemeye başla.
    const unsubscribe = subscribeReactions({
      set: (r) => setAll((prev) => withReaction(prev, r)),
      removed: (id) => {
        removed.add(id);
        setAll((prev) => prev.filter((x) => x.id !== id));
      },
    });
    getReactions(group, key.split(","))
      .then((loaded) => {
        if (!active) return;
        setAll((live) =>
          live.reduce(
            withReaction,
            loaded.filter((x) => !removed.has(x.id)),
          ),
        );
      })
      .catch((e) => logError(e, "messageReactions.load"));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [group, key]);

  const of = (messageId: string) => all.filter((x) => x.messageId === messageId);
  const mine = (messageId: string) => all.find((x) => x.messageId === messageId && x.userId === myId)?.value ?? null;

  /** Aynı tepkiye yeniden basınca kalkar. */
  async function react(messageId: string, value: ReactionValue) {
    if (!myId) return;
    const before = all.find((x) => x.messageId === messageId && x.userId === myId);
    const next = before && reactionKey(before.value) === reactionKey(value) ? null : value;
    const put = (id: string, v: ReactionValue) =>
      setAll((prev) => withReaction(prev, { id, messageId, userId: myId, value: v }));
    const drop = () => setAll((prev) => withoutReaction(prev, messageId, myId));
    if (next) put(before?.id ?? "", next);
    else drop();
    try {
      const id = await reactToMessage(messageId, group, next);
      if (next && id) put(id, next);
    } catch (e) {
      if (before) put(before.id, before.value);
      else drop();
      menu.openItems(t(isMessagingRestricted(e) ? "chatReport.restricted" : "messageReactions.failed"), []);
    }
  }

  /** Kim ne tepki verdi; kendi tepkin varsa kaldırılabilir. */
  function showWho(messageId: string) {
    const own = mine(messageId);
    menu.openWho(
      t("messageReactions.title"),
      groupReactions(of(messageId)).map((g) => ({
        value: g.value,
        names: g.userIds.map((id) => (id === myId ? t("messageReactions.you") : nameOf(id))).join(", "),
      })),
      own
        ? [{ label: t("messageReactions.remove"), icon: "close-circle-outline", onPress: () => react(messageId, own) }]
        : [],
    );
  }

  /** Basılı tutma menüsünün üstündeki tepki satırı. */
  const pickerFor = (messageId: string) => ({
    mine: mine(messageId),
    onPick: (v: ReactionValue) => react(messageId, v),
    onSticker: () => setStickerFor(messageId),
  });

  /** Ekrana konacak `StickerPicker` için. */
  const stickers = {
    visible: stickerFor !== null,
    userId: myId,
    onClose: () => setStickerFor(null),
    onPick: (v: ReactionValue) => {
      if (stickerFor) react(stickerFor, v);
    },
  };

  return { all, of, showWho, pickerFor, stickers };
}
