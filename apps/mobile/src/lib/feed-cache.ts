import AsyncStorage from "@react-native-async-storage/async-storage";
import type { FeedItem } from "@momenta/shared";

import { getLocale } from "@/lib/i18n";
import { getTitleMode } from "@/lib/title-mode";

/**
 * Akışın son görülen ilk sayfası, cihazda: Akış açılınca beklemeden bununla dolar, güncel hali arkadan gelir. Yalnızca
 * bu hesap ve bu dil / ad tercihi için geçerli; çıkışta silinir, 3 günden eskisi gösterilmez.
 */
const KEY = "momenta.feed.v1";
const MAX_AGE_MS = 3 * 24 * 60 * 60_000;

export interface FeedPages {
  forYou?: FeedItem[];
  following?: FeedItem[];
}
interface Saved extends FeedPages {
  owner: string;
  at: number;
}

const ownerOf = (userId: string) => `${userId}:${getLocale()}:${getTitleMode()}`;

export async function loadCachedFeed(userId: string): Promise<FeedPages> {
  try {
    const s = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null") as Saved | null;
    if (!s || s.owner !== ownerOf(userId) || Date.now() - s.at > MAX_AGE_MS) return {};
    return { forYou: s.forYou, following: s.following };
  } catch {
    return {};
  }
}

// Yazmalar sırayla: iki sekme art arda kaydedilince biri diğerini ezmesin.
let queue: Promise<void> = Promise.resolve();

export function saveCachedFeed(userId: string, pages: FeedPages): Promise<void> {
  queue = queue.then(async () => {
    const saved: Saved = { ...(await loadCachedFeed(userId)), ...pages, owner: ownerOf(userId), at: Date.now() };
    await AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
  });
  return queue;
}

export function clearCachedFeed(): Promise<void> {
  queue = queue.then(() => AsyncStorage.removeItem(KEY).catch(() => {}));
  return queue;
}
