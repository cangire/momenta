import type { MediaType } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { supabase } from "@/lib/supabase";

/**
 * Rozetler: o yıl bitirdikçe açılan emojiler. Her yıl sıfırdan başlar, eski yılların rozetleri durur. Bitirme
 * tarihlerinden hesaplanır, ayrıca saklanmaz; bildirim gitmez. "Yeni açıldı" kutlaması için görülenler yalnızca
 * cihazda tutulur.
 */
export const BADGE_GROUPS = [
  { key: "movie", types: ["movie"], steps: [5, 20, 50, 100] },
  { key: "tv", types: ["tv"], steps: [3, 10, 20, 40] },
  { key: "anime", types: ["anime"], steps: [3, 10, 20, 40] },
  { key: "book", types: ["book", "audiobook"], steps: [5, 20, 40, 75] },
  { key: "comics", types: ["manga", "novel", "comic"], steps: [3, 10, 20, 50] },
  { key: "game", types: ["game"], steps: [3, 10, 20, 40] },
  { key: "listen", types: ["music", "podcast"], steps: [5, 20, 50, 100] },
  // Kaç ayrı türde bir şey bitirildi.
  { key: "explorer", types: null, steps: [3, 4, 6, 8] },
] as const satisfies readonly {
  key: string;
  types: readonly MediaType[] | null;
  steps: readonly number[];
}[];

export type BadgeGroup = (typeof BADGE_GROUPS)[number]["key"];

/**
 * Yılın emoji takımı; adları `badges.names.<takım>` altında. Yeni yılınki o yıl gelene kadar hiçbir yerde gösterilmez.
 * Yeni takım yazılmadıysa en son takım sürer (çerçeve yine değişir).
 */
const EDITIONS = {
  y2026: {
    movie: ["🍿", "🎬", "🎥", "🏆"],
    tv: ["📺", "🛋️", "🌙", "👑"],
    anime: ["🍥", "🌸", "⛩️", "🐉"],
    book: ["📖", "📚", "🦉", "🏛️"],
    comics: ["💬", "🖋️", "🥷", "🦸"],
    game: ["🎮", "🕹️", "👾", "🚀"],
    listen: ["🎧", "🎵", "🎸", "🎤"],
    explorer: ["🧭", "🗺️", "🔭", "🪐"],
  },
  // Masal yılı.
  y2027: {
    movie: ["🎟️", "🎭", "🔮", "🏰"],
    tv: ["🕯️", "🐈", "🧙", "🦄"],
    anime: ["🦊", "🏮", "🎐", "👹"],
    book: ["🗝️", "📜", "🧚", "🐲"],
    comics: ["🎨", "🃏", "🦹", "⚡"],
    game: ["🎲", "🗡️", "🛡️", "💎"],
    listen: ["🔔", "🎻", "🎺", "🧜"],
    explorer: ["🥾", "⛵", "🌋", "☄️"],
  },
} as const satisfies Record<string, Record<BadgeGroup, readonly [string, string, string, string]>>;
export type BadgeEdition = keyof typeof EDITIONS;
export const editionOf = (year: number): BadgeEdition => (year >= 2027 ? "y2027" : "y2026");

const SHAPES = ["circle", "shield", "gem", "arch", "leaf"] as const;
export type BadgeShapeName = (typeof SHAPES)[number];
/** Çerçevenin şekli ve rengi (badge-shape) her yıl değişir: 2026 yuvarlak, 2027 kalkan... */
export const shapeOf = (year: number): BadgeShapeName =>
  SHAPES[(((year - 2026) % SHAPES.length) + SHAPES.length) % SHAPES.length];

export interface Badge {
  /** "2026:book:20" */
  id: string;
  year: number;
  group: BadgeGroup;
  /** 0-3 */
  level: 0 | 1 | 2 | 3;
  emoji: string;
  need: number;
  earned: boolean;
}

export interface YearFinish {
  year: number;
  type: MediaType;
  items: number;
}

/** Kişinin yıl yıl bitirdikleri; sunucuda henüz yoksa ya da okunamazsa null (bölüm gösterilmez). */
export async function getFinishesByYear(userId: string): Promise<YearFinish[] | null> {
  const { data, error } = await supabase.rpc("finishes_by_year", { p_user: userId });
  if (error) return null;
  return (data as YearFinish[]) ?? [];
}

export const thisYear = () => new Date().getFullYear();

export function badgesOf(finishes: YearFinish[], year: number): Badge[] {
  const done = new Map<MediaType, number>();
  for (const f of finishes) if (f.year === year) done.set(f.type, f.items);
  return BADGE_GROUPS.flatMap((g) => {
    const have = g.types ? g.types.reduce((n, ty) => n + (done.get(ty) ?? 0), 0) : done.size;
    return g.steps.map((need, i) => ({
      id: `${year}:${g.key}:${need}`,
      year,
      group: g.key,
      level: i as Badge["level"],
      emoji: EDITIONS[editionOf(year)][g.key][i],
      need,
      earned: have >= need,
    }));
  });
}

/** Rozetler 2026'da başladı; daha eski bitirme tarihleri (ör. Steam geçmişi) rozet açmaz. */
export const FIRST_BADGE_YEAR = 2026;

/** Rozet açılmış yıllar, yeniden eskiye; içinde bulunulan yıl hep başta. */
export function badgeYears(finishes: YearFinish[], current: number): number[] {
  const past = [...new Set(finishes.map((f) => f.year))].filter(
    (y) => y >= FIRST_BADGE_YEAR && y < current && badgesOf(finishes, y).some((b) => b.earned),
  );
  return [current, ...past.sort((a, b) => b - a)];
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
export async function takeNewBadges<B extends { id: string; earned: boolean }>(
  userId: string,
  badges: B[],
): Promise<B[]> {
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
