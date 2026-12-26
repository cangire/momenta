import type { MediaType } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { LibraryStatRow } from "@/lib/profile";

/**
 * Rozetler: bitirdikçe açılan emojiler. Kütüphane sayılarından hesaplanır, ayrıca saklanmaz; süre ya da hedef yok,
 * bildirim gitmez. "Yeni açıldı" kutlaması için görülenler yalnızca cihazda tutulur.
 */
export const BADGE_GROUPS = [
  { key: "movie", types: ["movie"], steps: [10, 50, 100, 250], emojis: ["🍿", "🎬", "🎥", "🏆"] },
  { key: "tv", types: ["tv"], steps: [5, 20, 50, 100], emojis: ["📺", "🛋️", "🌙", "👑"] },
  { key: "anime", types: ["anime"], steps: [5, 20, 50, 100], emojis: ["🍥", "🌸", "⛩️", "🐉"] },
  { key: "book", types: ["book", "audiobook"], steps: [5, 20, 50, 100], emojis: ["📖", "📚", "🦉", "🏛️"] },
  { key: "comics", types: ["manga", "novel", "comic"], steps: [5, 20, 50, 100], emojis: ["💬", "🖋️", "🥷", "🦸"] },
  { key: "game", types: ["game"], steps: [5, 20, 50, 100], emojis: ["🎮", "🕹️", "👾", "🚀"] },
  { key: "listen", types: ["music", "podcast"], steps: [10, 50, 100, 250], emojis: ["🎧", "🎵", "🎸", "🎤"] },
  // Kaç ayrı türde bir şey bitirildi.
  { key: "explorer", types: null, steps: [3, 5, 7, 9], emojis: ["🧭", "🗺️", "🔭", "🪐"] },
] as const satisfies readonly {
  key: string;
  types: readonly MediaType[] | null;
  steps: readonly number[];
  emojis: readonly string[];
}[];

export type BadgeGroup = (typeof BADGE_GROUPS)[number]["key"];

export interface Badge {
  /** "book:20" */
  id: string;
  group: BadgeGroup;
  /** 0-3 */
  level: 0 | 1 | 2 | 3;
  emoji: string;
  need: number;
  earned: boolean;
}

export function badgesOf(stats: LibraryStatRow[]): Badge[] {
  const done = new Map<MediaType, number>();
  for (const r of stats) if (r.status === "completed") done.set(r.type, (done.get(r.type) ?? 0) + r.items);
  const kinds = [...done.values()].filter((n) => n > 0).length;
  return BADGE_GROUPS.flatMap((g) => {
    const have = g.types ? g.types.reduce((n, ty) => n + (done.get(ty) ?? 0), 0) : kinds;
    return g.steps.map((need, i) => ({
      id: `${g.key}:${need}`,
      group: g.key,
      level: i as Badge["level"],
      emoji: g.emojis[i],
      need,
      earned: have >= need,
    }));
  });
}

/** Profilde her konunun yalnızca en yüksek rozeti görünür. */
export function topBadges(badges: Badge[]): Badge[] {
  return BADGE_GROUPS.flatMap((g) => badges.filter((b) => b.group === g.key && b.earned).slice(-1));
}

const key = (userId: string) => `momenta.badges:${userId}`;

/**
 * Bu cihazda ilk kez görülen rozetler. İlk çalışmada eldekiler sessizce kaydedilir (eski kullanıcıya art arda kutlama
 * çıkmasın); silinip yeniden eklenen içerik aynı rozeti ikinci kez kutlatmaz.
 */
export async function takeNewBadges(userId: string, badges: Badge[]): Promise<Badge[]> {
  const earned = badges.filter((b) => b.earned);
  let seen: string[] | null = null;
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(key(userId))) ?? "null");
    if (Array.isArray(parsed)) seen = parsed as string[];
  } catch {
    // Bozuk kayıt: ilk çalışma sayılır.
  }
  const fresh = seen ? earned.filter((b) => !seen.includes(b.id)) : [];
  if (!seen || fresh.length > 0) {
    const next = [...new Set([...(seen ?? []), ...earned.map((b) => b.id)])];
    await AsyncStorage.setItem(key(userId), JSON.stringify(next)).catch(() => {});
  }
  return fresh;
}
