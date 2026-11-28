import type { LibraryStatus, MediaType } from "@momenta/shared";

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
  source: "for_you" | "upcoming" | "popular" | "creation" | "book";
  reason: string;
  overview: string | null;
  creationId: string | null;
  releaseDate: string | null;
  myStatus: LibraryStatus | null;
}

export async function getReels(): Promise<Reel[]> {
  const { data, error } = await supabase.functions.invoke<{ reels: Reel[] }>("reels", { body: {} });
  if (error || !data) throw new Error("Yüklenemedi");
  // Liste anahtarları benzersiz olsun: aynı video ikinci kez gelirse at.
  const seen = new Set<string>();
  return data.reels.filter((r) => {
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
  await supabase.functions.invoke("reels", { body: { action: "blocked", mediaId, youtubeId } }).catch(() => {});
}

export const VIDEO_KIND_LABEL: Record<NonNullable<Reel["videoKind"]>, string> = {
  trailer: "Fragman",
  clip: "Kesit",
  featurette: "Kamera arkası",
};

/** Gruba / arkadaşa gönderirken soru: "bunu izleyelim mi?" */
export function togetherQuestion(type: Reel["type"]): string {
  if (type === "game") return "Bunu oynayalım mı?";
  if (type === "book" || type === "article") return "Bunu okuyalım mı?";
  if (type === "music" || type === "podcast") return "Bunu dinleyelim mi?";
  return "Bunu izleyelim mi?";
}
