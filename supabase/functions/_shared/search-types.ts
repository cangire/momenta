// Aramayı türe göre daraltma: yalnızca istenen türlerin kaynakları çağrılır (ör. ankette "Hangisini izleyelim?").

const SEARCH_TYPES = [
  "movie",
  "tv",
  "anime",
  "manga",
  "novel",
  "game",
  "book",
  "article",
  "music",
  "podcast",
  "audiobook",
  "comic",
  "youtube",
];

/** İstekteki tür listesi; verilmemişse, boşsa ya da tanınan tür yoksa null (hepsi aranır). */
export function parseSearchTypes(input: unknown): Set<string> | null {
  if (!Array.isArray(input)) return null;
  const types = new Set(input.filter((x): x is string => typeof x === "string" && SEARCH_TYPES.includes(x)));
  return types.size ? types : null;
}

/** TMDB ucu: yalnızca film ya da yalnızca dizi isteniyorsa kendi ucu (anime ikisinde de olabilir: karma arama). */
export function tmdbKind(types: Set<string> | null): "multi" | "movie" | "tv" {
  if (!types || types.has("anime") || types.has("movie") === types.has("tv")) return "multi";
  return types.has("movie") ? "movie" : "tv";
}

/** Animenin TMDB'deki biçimi: film (Ruhların Kaçışı) ya da dizi (One Piece); anime değilse / bilinmiyorsa null. */
export function animeKind(item: { type: string; metadata: Record<string, unknown> }): "movie" | "tv" | null {
  const kind = item.metadata.tmdb_type;
  return item.type === "anime" && (kind === "movie" || kind === "tv") ? kind : null;
}

/** Sonuç istenen türlerden mi? Film arayan anime filmlerini, dizi arayan anime dizilerini de görür. */
export function matchesTypes(types: Set<string>, item: { type: string; metadata: Record<string, unknown> }): boolean {
  const kind = animeKind(item);
  return types.has(item.type) || (kind !== null && types.has(kind));
}

/** Bu türlerden en az biri isteniyor mu? */
export const wantsAny = (types: Set<string> | null, ...of: string[]) => !types || of.some((x) => types.has(x));
