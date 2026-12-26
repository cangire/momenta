import { useEffect, useState } from "react";

import type { useConfirmMenu } from "@/components/confirm-menu";
import { t } from "@/lib/i18n";
import { isMessagingRestricted } from "@/lib/message-reports";
import {
  getReactions,
  groupReactions,
  reactToMessage,
  subscribeReactions,
  withReaction,
  withoutReaction,
  type MessageReaction,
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
  menu: Pick<ReturnType<typeof useConfirmMenu>, "openItems">;
}) {
  const [all, setAll] = useState<MessageReaction[]>([]);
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
  const mine = (messageId: string) => all.find((x) => x.messageId === messageId && x.userId === myId)?.emoji ?? null;

  /** Aynı tepkiye yeniden basınca kalkar. */
  async function react(messageId: string, emoji: string) {
    if (!myId) return;
    const before = all.find((x) => x.messageId === messageId && x.userId === myId);
    const next = before?.emoji === emoji ? null : emoji;
    const put = (id: string, e: string) =>
      setAll((prev) => withReaction(prev, { id, messageId, userId: myId, emoji: e }));
    const drop = () => setAll((prev) => withoutReaction(prev, messageId, myId));
    if (next) put(before?.id ?? "", next);
    else drop();
    try {
      const id = await reactToMessage(messageId, group, next);
      if (next && id) put(id, next);
    } catch (e) {
      if (before) put(before.id, before.emoji);
      else drop();
      menu.openItems(t(isMessagingRestricted(e) ? "chatReport.restricted" : "messageReactions.failed"), []);
    }
  }

  /** Kim ne tepki verdi; kendi tepkin varsa kaldırılabilir. */
  function showWho(messageId: string) {
    const own = mine(messageId);
    const lines = groupReactions(of(messageId)).map(
      (g) => `${g.emoji}  ${g.userIds.map((id) => (id === myId ? t("messageReactions.you") : nameOf(id))).join(", ")}`,
    );
    menu.openItems(
      t("messageReactions.title"),
      own
        ? [{ label: t("messageReactions.remove"), icon: "close-circle-outline", onPress: () => react(messageId, own) }]
        : [],
      lines.join("\n"),
    );
  }

  /** Basılı tutma menüsünün üstündeki tepki satırı. */
  const pickerFor = (messageId: string) => ({ mine: mine(messageId), onPick: (e: string) => react(messageId, e) });

  return { all, of, showWho, pickerFor };
}
