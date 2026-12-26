import type { ChatGif } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

/** Seçilebilen tepkiler; sunucu da yalnızca bunları kabul eder (message_reactions). */
export const REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "🔥", "👏"];

/** Emoji ya da KLIPY çıkartması. */
export type ReactionValue = string | ChatGif;

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  value: ReactionValue;
}

/** Aynı tepki mi: çıkartmada adresi, emojide kendisi. */
export const reactionKey = (v: ReactionValue) => (typeof v === "string" ? v : v.url);

interface Row {
  id: string;
  message_id: string | null;
  group_message_id: string | null;
  user_id: string;
  emoji: string | null;
  sticker: ChatGif | null;
}

const toReaction = (r: Row): MessageReaction => ({
  id: r.id,
  messageId: r.message_id ?? r.group_message_id ?? "",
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

/** Sohbetteki tepkiler. `ids`: grup sohbetinde grubun kendisi, kişi sohbetinde aradaki öneriler. */
export async function getReactions(group: boolean, ids: string[]): Promise<MessageReaction[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const parts = await Promise.all(
    chunks.map(async (part) => {
      const columns = "id, message_id, group_message_id, user_id, emoji, sticker";
      const table = supabase.from("message_reactions");
      const query = group
        ? table.select(`${columns}, message:chat_group_messages!inner(group_id)`).in("message.group_id", part)
        : table
            .select(`${columns}, message:recommendation_messages!inner(recommendation_id)`)
            .in("message.recommendation_id", part);
      const { data, error } = await query.order("created_at", { ascending: false }).limit(1000);
      if (error) throw error;
      return ((data ?? []) as unknown as Row[]).map(toReaction);
    }),
  );
  return parts.flat().reverse();
}

/** Tepki ver ya da değiştir; `value` null ise kaldır. */
export async function reactToMessage(
  messageId: string,
  group: boolean,
  value: ReactionValue | null,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("react_message", {
    p_id: messageId,
    p_group: group,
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
