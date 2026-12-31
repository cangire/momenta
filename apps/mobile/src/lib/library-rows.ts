import type { LibraryItem, LibraryStatus, MediaType } from "@momenta/shared";

export interface LibraryRow {
  media_id: string;
  source: string;
  playtime_minutes: number | null;
  progress_season: number | null;
  progress_episode: number | null;
  owned: boolean;
  owned_platform: string | null;
  watch_provider?: string | null;
  status: LibraryStatus;
  rating: number | null;
  updated_at: string;
  added_at?: string | null;
  media_items: {
    id: string;
    type: MediaType;
    title: string;
    original_title: string | null;
    year: number | null;
    poster_url: string | null;
    genres: string[];
    season_episodes?: unknown;
    last_aired?: { season: number; episode: number } | null;
    chapters?: string | null;
    volumes?: string | null;
    issues?: string | null;
    item_count?: string | null;
    publish_status?: string | null;
    yt_kind?: string | null;
  } | null;
}

const numOrNull = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseInt(v, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** İlerleme takibi bilgisi (yalnızca dizi, anime, manga, novel, çizgi roman, YouTube serisi için anlamlı). */
export function trackOf(m: NonNullable<LibraryRow["media_items"]>): LibraryItem["track"] {
  const se = Array.isArray(m.season_episodes) ? (m.season_episodes as unknown[]).map((x) => numOrNull(x) ?? 0) : null;
  return {
    seasonEpisodes: se?.length ? se : null,
    ...(m.last_aired ? { lastAired: m.last_aired } : {}),
    readTotal: numOrNull(
      m.type === "novel" ? m.volumes : m.type === "comic" ? m.issues : m.type === "youtube" ? m.item_count : m.chapters,
    ),
    ongoing: m.publish_status === "releasing" || m.publish_status === "hiatus",
    videoSeries: m.yt_kind === "playlist",
  };
}

/** İlerleme bilgisi (trackOf). */
export const TRACK_SELECT =
  "season_episodes:metadata->season_episodes, last_aired:metadata->aired->last, chapters:metadata->>chapters, volumes:metadata->>volumes, issues:metadata->>issues, item_count:metadata->>item_count, publish_status:metadata->>publish_status, yt_kind:metadata->>yt_kind" as const;

export const LIBRARY_SELECT =
  `media_id, status, rating, owned, owned_platform, watch_provider, source, updated_at, added_at, playtime_minutes, progress_season, progress_episode, media_items(id, type, title:title_l, original_title, year, poster_url:poster_l, genres, ${TRACK_SELECT})` as const;

export function toItem(r: LibraryRow): LibraryItem {
  return {
    status: r.status,
    rating: r.rating,
    updatedAt: r.updated_at,
    addedAt: r.added_at ?? r.updated_at,
    owned: r.owned,
    ownedPlatform: r.owned_platform,
    watchProvider: r.watch_provider ?? null,
    playtimeMinutes: r.playtime_minutes,
    source: r.source,
    progress: r.progress_season ? { season: r.progress_season, episode: r.progress_episode ?? 0 } : null,
    media: {
      id: r.media_items!.id,
      type: r.media_items!.type,
      title: r.media_items!.title,
      originalTitle: r.media_items!.original_title,
      year: r.media_items!.year,
      posterUrl: r.media_items!.poster_url,
      genres: r.media_items!.genres,
    },
    track: r.status === "in_progress" ? trackOf(r.media_items!) : null,
  };
}
