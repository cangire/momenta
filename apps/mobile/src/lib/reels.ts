import {
  isListenType,
  isPlayType,
  isReadType,
  type LibraryStatus,
  type MediaType,
} from "@momenta/shared";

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
}

/** Bir sayfa reels. `cursor` önceki yanıtın `nextCursor`'ı (ilk sayfa 0); `nextCursor` null ise akış bitti. */
export async function getReels(cursor = 0): Promise<{ reels: Reel[]; nextCursor: number | null }> {
  const { data, error } = await supabase.functions.invoke<{ reels: Reel[]; nextCursor?: number | null }>(
    "reels",
    { body: { cursor } },
  );
  if (error || !data) throw new Error(t("reels.loadFailedErr"));
  return { reels: uniqueReels(data.reels), nextCursor: data.nextCursor ?? null };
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
  return r.youtubeId ? `v-${r.youtubeId}` : `m-${r.source}-${r.mediaId}`;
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
