import { supabase } from "@/lib/supabase";

/** Seçilebilen tepkiler; sunucu da yalnızca bunları kabul eder (message_reactions). */
export const REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "🔥", "👏"];

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
}

interface Row {
  id: string;
  message_id: string | null;
  group_message_id: string | null;
  user_id: string;
  emoji: string;
}

const toReaction = (r: Row): MessageReaction => ({
  id: r.id,
  messageId: r.message_id ?? r.group_message_id ?? "",
  userId: r.user_id,
  emoji: r.emoji,
});

/** Kişinin bu mesajdaki tepkisini koy ya da değiştir (kişi başına mesajda tek tepki). */
export const withReaction = (list: MessageReaction[], r: MessageReaction): MessageReaction[] => [
  ...list.filter((x) => x.messageId !== r.messageId || x.userId !== r.userId),
  r,
];

export const withoutReaction = (list: MessageReaction[], messageId: string, userId: string) =>
  list.filter((x) => x.messageId !== messageId || x.userId !== userId);

/** Aynı tepkiler bir arada, en çok verilen önce. */
export function groupReactions(list: MessageReaction[]): { emoji: string; userIds: string[] }[] {
  const byEmoji = new Map<string, string[]>();
  for (const r of list) byEmoji.set(r.emoji, [...(byEmoji.get(r.emoji) ?? []), r.userId]);
  return [...byEmoji]
    .map(([emoji, userIds]) => ({ emoji, userIds }))
    .sort((a, b) => b.userIds.length - a.userIds.length);
}

const ID_CHUNK = 60;

/** Sohbetteki tepkiler. `ids`: grup sohbetinde grubun kendisi, kişi sohbetinde aradaki öneriler. */
export async function getReactions(group: boolean, ids: string[]): Promise<MessageReaction[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const parts = await Promise.all(
    chunks.map(async (part) => {
      const columns = "id, message_id, group_message_id, user_id, emoji";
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

/** Tepki ver ya da değiştir; `emoji` null ise kaldır. */
export async function reactToMessage(messageId: string, group: boolean, emoji: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc("react_message", { p_id: messageId, p_group: group, p_emoji: emoji });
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
