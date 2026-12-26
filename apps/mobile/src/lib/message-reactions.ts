import type { ChatGif } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

/** Menüdeki varsayılan tepkiler; bütün liste lib/reaction-emojis içinde. */
export const REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "🔥", "👏"];

/** Emoji ya da KLIPY çıkartması. */
export type ReactionValue = string | ChatGif;

export interface MessageReaction {
  id: string;
  /** Mesajın ya da öneri kartının kimliği. */
  messageId: string;
  userId: string;
  value: ReactionValue;
}

/** Aynı tepki mi: çıkartmada adresi, emojide kendisi. */
export const reactionKey = (v: ReactionValue) => (typeof v === "string" ? v : v.url);

interface Row {
  id: string;
  target_id: string;
  user_id: string;
  emoji: string | null;
  sticker: ChatGif | null;
}

const toReaction = (r: Row): MessageReaction => ({
  id: r.id,
  messageId: r.target_id,
  userId: r.user_id,
  value: r.sticker ?? r.emoji ?? "",
});

/** Kişinin bu mesajdaki tepkisini koy ya da değiştir (kişi başına mesajda tek tepki). */
export const withReaction = (list: MessageReaction[], r: MessageReaction): MessageReaction[] => [
  ...list.filter((x) => x.messageId !== r.messageId || x.userId !== r.userId),
  r,
];

export const withoutReaction = (list: MessageReaction[], messageId: string, userId: string) =>
  list.filter((x) => x.messageId !== messageId || x.userId !== userId);

/** Aynı tepkiler bir arada, en çok verilen önce. */
export function groupReactions(list: MessageReaction[]): { value: ReactionValue; userIds: string[] }[] {
  const groups = new Map<string, { value: ReactionValue; userIds: string[] }>();
  for (const r of list) {
    const key = reactionKey(r.value);
    const g = groups.get(key) ?? { value: r.value, userIds: [] };
    groups.set(key, { ...g, userIds: [...g.userIds, r.userId] });
  }
  return [...groups.values()].sort((a, b) => b.userIds.length - a.userIds.length);
}

const ID_CHUNK = 60;

/** Neye tepki verildi: kişi sohbeti mesajı, grup mesajı ya da kişi sohbetindeki öneri kartı. */
export type ReactionTarget = "message" | "group" | "recommendation";

/** Sohbetteki tepkiler. `ids`: grup sohbetinde grubun kendisi, kişi sohbetinde aradaki öneriler (kartları da dahil). */
export async function getReactions(group: boolean, ids: string[]): Promise<MessageReaction[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const columns = "id, target_id, user_id, emoji, sticker";
  const select = (extra: string, column: string, part: string[]) =>
    supabase
      .from("message_reactions")
      .select(columns + extra)
      .in(column, part)
      .order("created_at", { ascending: false })
      .limit(1000);
  const results = await Promise.all(
    chunks.flatMap((part) =>
      group
        ? [select(", message:chat_group_messages!inner(group_id)", "message.group_id", part)]
        : [
            select(", message:recommendation_messages!inner(recommendation_id)", "message.recommendation_id", part),
            select("", "recommendation_id", part),
          ],
    ),
  );
  return results
    .flatMap(({ data, error }) => {
      if (error) throw error;
      return ((data ?? []) as unknown as Row[]).map(toReaction);
    })
    .reverse();
}

/** Tepki ver ya da değiştir; `value` null ise kaldır. */
export async function reactToMessage(
  id: string,
  target: ReactionTarget,
  value: ReactionValue | null,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("react_message", {
    p_id: id,
    p_kind: target,
    p_emoji: typeof value === "string" ? value : null,
    p_sticker: typeof value === "string" ? null : value,
  });
  if (error) throw error;
  return data as string | null;
}

let channels = 0;

/**
 * Tepkileri canlı dinle. Sunucu yalnızca görebildiğin mesajlarınkini gönderir; başka sohbetlerinki de gelebilir,
 * mesaj kimliğiyle eşleştiği için ekranda görünmez. Kaldırılan tepkinin yalnızca kendi kimliği gelir.
 */
export function subscribeReactions(on: { set: (r: MessageReaction) => void; removed: (id: string) => void }) {
  const table = { schema: "public", table: "message_reactions" };
  const channel = supabase
    .channel(`message-reactions:${++channels}`)
    .on("postgres_changes", { event: "INSERT", ...table }, (p) => on.set(toReaction(p.new as Row)))
    .on("postgres_changes", { event: "UPDATE", ...table }, (p) => on.set(toReaction(p.new as Row)))
    .on("postgres_changes", { event: "DELETE", ...table }, (p) => on.removed((p.old as { id: string }).id))
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}
