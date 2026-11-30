// İçeriğin YouTube videoları (fragman, sahne kesitleri, tanıtım): Reels ve meme dublajı için.
// Yalnızca gömülebilenler.

import { anilistTrailerKey } from "./anilist.ts";
import { igdbTrailerKey } from "./igdb.ts";
import { tmdbReelVideos, type TmdbVideo } from "./tmdb.ts";

/** YouTube gömülebilir mi? (oEmbed: kapalı / silinmiş / gömmeye izin vermeyen videolarda 401-404). */
export async function embeddable(key: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${key}`)}`,
    );
    await res.body?.cancel();
    return res.ok;
  } catch {
    return true;
  }
}

/**
 * Dikey video mu (YouTube Shorts)? YouTube dikey videolar için dikey kapak resmi (oardefault) üretir; yatay
 * videolarda 404. (Shorts sayfası sunucudan istenince çerez onayına yönlendirdiği için resim sunucusu kullanılır.)
 */
export async function isShort(key: string): Promise<boolean> {
  try {
    const res = await fetch(`https://i.ytimg.com/vi/${key}/oardefault.jpg`, { method: "HEAD" });
    await res.body?.cancel();
    return res.status === 200;
  } catch {
    return false;
  }
}

/** Önbellekteki video listesinin biçimi; değişince eski önbellek yeniden alınır (dil bilgisi eklendi). */
export const VIDEOS_VERSION = 6;

/** Metadata içindeki tmdb / anilist / igdb kimliğinden videolar. */
export async function mediaVideos(meta: Record<string, unknown>): Promise<TmdbVideo[]> {
  let vids: TmdbVideo[] = [];
  const tmdbId = Number(meta.tmdb_id);
  if (Number.isFinite(tmdbId) && tmdbId > 0) {
    vids = await tmdbReelVideos(meta.tmdb_type === "movie" ? "movie" : "tv", tmdbId);
  } else if (typeof meta.anilist_id === "number") {
    const k = await anilistTrailerKey(meta.anilist_id);
    // AniList fragmanları genelde Japonca tanıtım videoları (PV): orijinal dil.
    if (k) vids = [{ key: k, kind: "trailer", name: "", lang: "ja" }];
  } else if (typeof meta.igdb_id === "number") {
    const k = await igdbTrailerKey(meta.igdb_id);
    if (k) vids = [{ key: k, kind: "trailer", name: "" }];
  }
  const [ok, vertical] = await Promise.all([
    Promise.all(vids.map((v) => embeddable(v.key))),
    Promise.all(vids.map((v) => isShort(v.key))),
  ]);
  return vids.map((v, i) => (vertical[i] ? { ...v, vertical: true } : v)).filter((_, i) => ok[i]);
}

