import type { LibraryStatus, MediaType } from "@momenta/shared";

import type { EpisodeRef } from "@/lib/community";
import { supabase } from "@/lib/supabase";

export interface EpisodePage {
  /** Sohbetin kimliği (yorumların hedefi). */
  id: string;
  media: { id: string; title: string; type: MediaType; posterUrl: string | null };
  /** Sezon başına bölüm sayısı; bilinmiyorsa null. */
  seasons: number[] | null;
  /** Bakanın geldiği yer. */
  viewer: { status: LibraryStatus | null; season: number; episode: number };
}

export interface EpisodeTalk {
  season: number;
  episode: number;
  count: number;
}

type Row = {
  id: string;
  media_title: string;
  media_type: MediaType;
  poster_url: string | null;
  season_episodes: unknown;
  viewer_status: LibraryStatus | null;
  viewer_season: number | null;
  viewer_episode: number | null;
};

export async function getEpisodePage(ref: EpisodeRef): Promise<EpisodePage | null> {
  const { data, error } = await supabase.rpc("episode_page", {
    p_media: ref.mediaId,
    p_season: ref.season,
    p_episode: ref.episode,
  });
  if (error) throw error;
  const r = (data as Row[] | null)?.[0];
  if (!r) return null;
  const seasons = Array.isArray(r.season_episodes) ? (r.season_episodes as number[]) : null;
  return {
    id: r.id,
    media: { id: ref.mediaId, title: r.media_title, type: r.media_type, posterUrl: r.poster_url },
    seasons: seasons?.length ? seasons : null,
    viewer: { status: r.viewer_status, season: r.viewer_season ?? 1, episode: r.viewer_episode ?? 0 },
  };
}

/** Konuşulan bölümler; sunucuda henüz yoksa null (bağlantı gösterilmez). */
export async function getEpisodeTalks(mediaId: string): Promise<EpisodeTalk[] | null> {
  const { data, error } = await supabase.rpc("episode_talks", { p_media: mediaId });
  if (error) return null;
  return ((data as { season: number; episode: number; n: number }[]) ?? []).map((r) => ({
    season: r.season,
    episode: r.episode,
    count: r.n,
  }));
}

type Place = { season: number; episode: number };

/** Bakan bu bölümü izledi mi? İzlemediyse yorumlar kapalı gelir. */
export function hasReached(viewer: EpisodePage["viewer"], at: Place): boolean {
  if (viewer.status === "completed") return true;
  return viewer.season > at.season || (viewer.season === at.season && viewer.episode >= at.episode);
}

/** Önceki / sonraki bölüm; sezon sınırlarını atlar. Bölüm sayısı bilinmiyorsa sezon içinde sınırsız ilerler. */
export function neighbour(seasons: number[] | null, at: Place, step: 1 | -1): Place | null {
  const count = (s: number) => seasons?.[s - 1] ?? null;
  if (step === 1) {
    const last = count(at.season);
    if (last === null) return seasons && at.season > seasons.length ? null : { ...at, episode: at.episode + 1 };
    if (at.episode < last) return { ...at, episode: at.episode + 1 };
    return count(at.season + 1) ? { season: at.season + 1, episode: 1 } : null;
  }
  if (at.episode > 1) return { ...at, episode: at.episode - 1 };
  const before = at.season > 1 ? count(at.season - 1) : null;
  return before ? { season: at.season - 1, episode: before } : null;
}
