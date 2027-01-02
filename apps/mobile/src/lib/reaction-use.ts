import AsyncStorage from "@react-native-async-storage/async-storage";

import { REACTIONS, reactionKey, type ReactionValue } from "@/lib/message-reactions";

/** Verdiğin tepkilerin sayısı: menüde sık kullandıkların öne gelsin. Yalnızca bu cihazda durur, çıkışta silinir. */
export interface ReactionUse {
  value: ReactionValue;
  count: number;
  at: number;
}

const PREFIX = "momenta.reactions.v1:";
/** Az kullanılanlar düşer; liste büyümesin. */
const KEEP = 40;

const byUse = (a: ReactionUse, b: ReactionUse) => b.count - a.count || b.at - a.at;

export function countUse(uses: ReactionUse[], value: ReactionValue, at: number): ReactionUse[] {
  const key = reactionKey(value);
  const before = uses.find((u) => reactionKey(u.value) === key);
  const rest = uses.filter((u) => u !== before).sort(byUse);
  return [{ value, count: (before?.count ?? 0) + 1, at }, ...rest.slice(0, KEEP - 1)].sort(byUse);
}

/** Menüdeki satır: en çok kullandıkların, boş kalan yerlerde varsayılanlar. */
export function quickReactions(uses: ReactionUse[]): ReactionValue[] {
  const used = [...uses].sort(byUse).map((u) => u.value);
  const keys = new Set(used.map(reactionKey));
  return [...used, ...REACTIONS.filter((e) => !keys.has(e))].slice(0, REACTIONS.length);
}

export async function loadReactionUse(userId: string): Promise<ReactionUse[]> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(PREFIX + userId)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export const saveReactionUse = (userId: string, uses: ReactionUse[]) =>
  AsyncStorage.setItem(PREFIX + userId, JSON.stringify(uses)).catch(() => {});

export async function clearReactionUse() {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => AsyncStorage.removeItem(k).catch(() => {})));
}
