// Bölüm yorumunun hedefi: içerik + sezon + bölüm (istemciden gelir, burada doğrulanır).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EpisodeTarget {
  media_id: string;
  season: number;
  episode: number;
}

export function parseEpisodeTarget(input: unknown): EpisodeTarget | null {
  if (!input || typeof input !== "object") return null;
  const { mediaId, season, episode } = input as Record<string, unknown>;
  const whole = (v: unknown, max: number): v is number =>
    Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;
  if (typeof mediaId !== "string" || !UUID.test(mediaId) || !whole(season, 200) || !whole(episode, 5000)) return null;
  return { media_id: mediaId, season, episode };
}
