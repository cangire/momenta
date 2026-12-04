import {
  isListenType,
  isPlayType,
  isReadType,
  type LibraryStatus,
  type MediaType,
} from "@momenta/shared";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export interface Reel {
  mediaId: string;
  /** "creation" = Sizden gelenler eseri. */
  type: MediaType | "creation";
  title: string;
  posterUrl: string | null;
  year: number | null;
  youtubeId: string | null;
  /** trailer = fragman, clip = kesit, featurette = kamera arkası */
  videoKind: "trailer" | "clip" | "featurette" | null;
  /** Fragmanın dil sürümleri (ilk eleman varsayılan); dil seçeneği için. */
  trailers?: { key: string; lang: string | null; variant?: "dub" | "sub" | null; vertical?: boolean }[];
  /** Dikey video (YouTube Shorts): oynatıcı kırpmaz. */
  vertical?: boolean;
  /** Spoiler içerebilir (sahne): dokunulana kadar gizli. */
  spoiler?: boolean;
  source: "for_you" | "upcoming" | "popular" | "creation" | "book";
  reason: string;
  overview: string | null;
  creationId: string | null;
  releaseDate: string | null;
  myStatus: LibraryStatus | null;
  /** Karışık turlarda (akış bitince baştan) kaçıncı tur: liste anahtarı tekrar etmesin. */
  round?: number;
}

/** Akışta sıradaki istek: sayfa ve tur (0 = yeni videolar, görülenler hariç; 1+ = karışık, görülenler dahil). */
export type ReelsCursor = { page: number; round: number };
const MAX_ROUNDS = 5;

/**
 * Bir sayfa reels. Boş sayfaları (hepsi görülmüş) atlar; akış bitince baştan karışık sırayla devam eder.
 * `next` null ise gösterilecek bir şey kalmadı.
 */
export async function getReels(
  cursor: ReelsCursor = { page: 0, round: 0 },
): Promise<{ reels: Reel[]; next: ReelsCursor | null }> {
  const seen = cursor.round === 0 ? await seenReelKeys() : [];
  let c = cursor;
  for (let tries = 0; tries < 12; tries++) {
    const { data, error } = await supabase.functions.invoke<{ reels: Reel[]; nextCursor?: number | null }>("reels", {
      body: c.round === 0 ? { cursor: c.page, seen } : { cursor: c.page, shuffle: true },
    });
    if (error || !data) throw new Error(t("reels.loadFailedErr"));
    const round = c.round;
    const reels = uniqueReels(round ? data.reels.map((r) => ({ ...r, round })) : data.reels);
    const next: ReelsCursor | null =
      data.nextCursor != null
        ? { page: data.nextCursor, round }
        : round < MAX_ROUNDS && (round === 0 || reels.length > 0)
          ? { page: 0, round: round + 1 }
          : null;
    if (reels.length || !next) return { reels, next };
    c = next;
  }
  return { reels: [], next: null };
}

// Görülen reels'ler (cihazda): birkaç gün tekrar gösterilmez.
const SEEN_KEY = "reels-seen-v1";
const SEEN_TTL_MS = 3 * 86400_000;
const SEEN_MAX = 500;
let seenCache: Record<string, number> | null = null;

async function seenMap(): Promise<Record<string, number>> {
  if (seenCache) return seenCache;
  const raw = await AsyncStorage.getItem(SEEN_KEY).catch(() => null);
  try {
    seenCache = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    seenCache = {};
  }
  return seenCache;
}

async function seenReelKeys(): Promise<string[]> {
  const now = Date.now();
  return Object.entries(await seenMap())
    .filter(([, at]) => now - at < SEEN_TTL_MS)
    .map(([k]) => k);
}

/** Ekranda gösterilen reel'i görüldü say. */
export async function markReelSeen(r: Reel) {
  const map = await seenMap();
  const k = r.youtubeId ? `v-${r.youtubeId}` : `m-${r.source}-${r.mediaId}`;
  if (map[k]) return;
  const now = Date.now();
  map[k] = now;
  const kept = Object.entries(map)
    .filter(([, at]) => now - at < SEEN_TTL_MS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, SEEN_MAX);
  seenCache = Object.fromEntries(kept);
  await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(seenCache)).catch(() => {});
}

/** Liste anahtarları benzersiz olsun: aynı video ikinci kez gelirse at. */
export function uniqueReels(list: Reel[]): Reel[] {
  const seen = new Set<string>();
  return list.filter((r) => {
    const k = reelKey(r);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function reelKey(r: Reel): string {
  const base = r.youtubeId ? `v-${r.youtubeId}` : `m-${r.source}-${r.mediaId}`;
  return r.round ? `${base}-r${r.round}` : base;
}

/** Oynatılamayan video (ülkede yasaklı, gömmeye kapalı): sunucu bir daha göstermesin. */
export async function reportBlockedVideo(mediaId: string, youtubeId: string) {
  await supabase.functions
    .invoke("reels", { body: { action: "blocked", mediaId, youtubeId } })
    .catch(() => {});
}

export const videoKindLabel = (kind: NonNullable<Reel["videoKind"]>): string =>
  t(
    kind === "trailer"
      ? "reels.kindTrailer"
      : kind === "clip"
        ? "reels.kindClip"
        : "reels.kindFeaturette",
  );

/** Gruba / arkadaşa gönderirken soru: "bunu izleyelim mi?" */
export function togetherQuestion(type: Reel["type"]): string {
  if (type !== "creation" && isPlayType(type)) return t("reels.togetherPlay");
  if (type !== "creation" && isReadType(type)) return t("reels.togetherRead");
  if (type !== "creation" && isListenType(type))
    return t("reels.togetherListen");
  return t("reels.togetherWatch");
}
