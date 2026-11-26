/** Momenta'daki beş içerik türü. */
export const MEDIA_TYPES = ["movie", "tv", "anime", "game", "book"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

/** Kullanıcının bir içerikle ilişkisi (izledim / oynuyorum / istek listesi ...). */
export const LIBRARY_STATUSES = ["planned", "in_progress", "completed", "dropped"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

/** Dış veri kaynakları. */
export type ExternalSource = "tmdb" | "anilist" | "igdb" | "steam" | "openlibrary";

export interface MediaItem {
  id: string;
  type: MediaType;
  title: string;
  originalTitle?: string;
  year?: number;
  posterUrl?: string;
  genres: string[];
}

/** Türkçe etiketler — arayüzde kullanılacak. */
export const MEDIA_TYPE_LABELS_TR: Record<MediaType, string> = {
  movie: "Film",
  tv: "Dizi",
  anime: "Anime",
  game: "Oyun",
  book: "Kitap",
};

/** Arama sonucu — `search` Edge Function'ının döndürdüğü biçim. */
export interface SearchResult {
  id: string;
  type: MediaType;
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterUrl: string | null;
  genres: string[];
}
