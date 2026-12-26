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
import { countUse, loadReactionUse, quickReactions, saveReactionUse, type ReactionUse } from "@/lib/reaction-use";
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
  /** "+" penceresinin açıldığı mesaj. */
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [uses, setUses] = useState<ReactionUse[]>([]);
  const key = ids.join(",");

  useEffect(() => {
    if (!myId) return;
    let active = true;
    loadReactionUse(myId).then((u) => active && setUses(u));
    return () => {
      active = false;
    };
  }, [myId]);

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
    // Kişi sohbetinde öneri kartlarının kimliği `ids` içinde.
    const target = group ? "group" : ids.includes(messageId) ? "recommendation" : "message";
    const put = (id: string, v: ReactionValue) =>
      setAll((prev) => withReaction(prev, { id, messageId, userId: myId, value: v }));
    const drop = () => setAll((prev) => withoutReaction(prev, messageId, myId));
    if (next) put(before?.id ?? "", next);
    else drop();
    try {
      const id = await reactToMessage(messageId, target, next);
      if (next && id) put(id, next);
      if (next) {
        const counted = countUse(uses, next, Date.now());
        setUses(counted);
        saveReactionUse(myId, counted);
      }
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
    options: quickReactions(uses),
    mine: mine(messageId),
    onPick: (v: ReactionValue) => react(messageId, v),
    onMore: () => setMoreFor(messageId),
  });

  /** Ekrana konacak `ReactionSheet` için. */
  const sheet = {
    visible: moreFor !== null,
    userId: myId,
    onClose: () => setMoreFor(null),
    onPick: (v: ReactionValue) => {
      if (moreFor) react(moreFor, v);
    },
  };

  return { all, of, showWho, pickerFor, sheet };
}
