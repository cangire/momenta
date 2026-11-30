// AniList GraphQL istemcisi — anahtar gerektirmez. Limit: dakikada ~30 istek (IP başına).

import type { CatalogItem } from "./tmdb.ts";
import { normalize, titleMatchScore } from "./text.ts";
import { episodeKind, episodeLabel, markEpisodes } from "./episodes.ts";

const ENDPOINT = "https://graphql.anilist.co";

// AniList türlerinin Türkçe karşılıkları.
const GENRES_TR: Record<string, string> = {
  Action: "Aksiyon",
  Adventure: "Macera",
  Comedy: "Komedi",
  Drama: "Dram",
  Ecchi: "Ecchi",
  Fantasy: "Fantastik",
  Horror: "Korku",
  "Mahou Shoujo": "Büyülü Kız",
  Mecha: "Mecha",
  Music: "Müzik",
  Mystery: "Gizem",
  Psychological: "Psikolojik",
  Romance: "Romantik",
  "Sci-Fi": "Bilim Kurgu",
  "Slice of Life": "Gündelik Hayat",
  Sports: "Spor",
  Supernatural: "Doğaüstü",
  Thriller: "Gerilim",
};

const FORMAT_TYPE: Record<string, "tv" | "movie"> = { MOVIE: "movie" };

interface AnilistTitle {
  romaji: string | null;
  english: string | null;
  native: string | null;
}

interface AnilistMedia {
  id: number;
  title: AnilistTitle;
  format: string | null;
  seasonYear: number | null;
  startDate: { year: number | null; month?: number | null; day?: number | null } | null;
  coverImage: { large: string | null } | null;
  genres: string[];
  averageScore: number | null;
  popularity: number | null;
  episodes: number | null;
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`AniList hatası: ${res.status}`);
  const json = (await res.json()) as { data: T; errors?: { message: string }[] };
  if (json.errors?.length) throw new Error(`AniList: ${json.errors[0].message}`);
  return json.data;
}

const SEARCH_QUERY = `
query ($q: String) {
  Page(perPage: 12) {
    media(search: $q, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id title { romaji english native } format seasonYear startDate { year }
      coverImage { large } genres averageScore popularity episodes
    }
  }
}`;

export interface AnilistSearchItem {
  anilistId: number;
  titles: string[];
  year: number | null;
  item: CatalogItem;
  score: number;
}

export async function searchAnilist(query: string): Promise<AnilistSearchItem[]> {
  const data = await gql<{ Page: { media: AnilistMedia[] } }>(SEARCH_QUERY, { q: query });
  return data.Page.media.map((m, index) => {
    const year = m.seasonYear ?? m.startDate?.year ?? null;
    const titles = [m.title.english, m.title.romaji, m.title.native].filter((t): t is string => !!t);
    const item = toAnilistItem(m);
    const score = titleMatchScore(titles, query) + Math.log10((m.popularity ?? 0) / 25 + 1) - index * 0.05;
    return { anilistId: m.id, titles, year, item, score };
  });
}

function toAnilistItem(m: AnilistMedia): CatalogItem {
  const year = m.seasonYear ?? m.startDate?.year ?? null;
  const item: CatalogItem = {
    external_id: `anime:${m.id}`,
    type: "anime",
    // Türkçe başlık yok; İngilizce varsa onu, yoksa romaji kullan.
    title: m.title.english ?? m.title.romaji ?? m.title.native ?? "",
    original_title: m.title.native ?? m.title.romaji,
    year,
    poster_url: m.coverImage?.large ?? null,
    genres: m.genres.map((g) => GENRES_TR[g]).filter(Boolean),
    metadata: {
      anilist_id: m.id,
      anilist_format: m.format,
      tmdb_type: FORMAT_TYPE[m.format ?? ""] ?? "tv",
      vote_average: m.averageScore ? m.averageScore / 10 : null,
      // AniList "popularity" listesine ekleyen kullanıcı sayısıdır; TMDB oy sayısından ~25 kat büyük.
      vote_count: Math.round((m.popularity ?? 0) / 25),
      episodes: m.episodes,
    },
  };
  return item;
}

/** TMDB'deki bir animeyle aynı yapım mı? Başlıklardan biri tutmalı ve yıl ±1 olmalı. */
export function isSameAnime(
  a: { titles: string[]; year: number | null },
  b: { titles: string[]; year: number | null },
): boolean {
  if (a.year && b.year && Math.abs(a.year - b.year) > 1) return false;
  // "Hunter x Hunter (2011)" ile "HUNTER×HUNTER" aynı yapım: yıl eklerini ve tek harfli ayraçları at.
  const key = (t: string) =>
    normalize(t.replace(/\(\d{4}\)/g, ""))
      .split(" ")
      .filter((w) => w.length > 1)
      .join(" ");
  const na = new Set(a.titles.map(key).filter(Boolean));
  return b.titles.map(key).some((t) => na.has(t));
}

/** TMDB'den gelen bir anime için AniList kaydını bul. */
export async function findAnilistMatch(titles: string[], year: number | null): Promise<number | null> {
  for (const title of titles.slice(0, 2)) {
    const results = await searchAnilist(title);
    const hit = results.find((r) => isSameAnime({ titles, year }, r));
    if (hit) return hit.anilistId;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Detay

const DETAIL_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id title { romaji english native } format seasonYear startDate { year }
    coverImage { large } bannerImage genres averageScore popularity episodes duration
    description(asHtml: false)
    externalLinks { site url type isDisabled icon }
    characters(sort: [ROLE, RELEVANCE], perPage: 10) {
      edges {
        role
        node { name { full } image { medium } }
        voiceActors(language: JAPANESE) { name { full } }
      }
    }
  }
}`;

interface AnilistDetailRaw extends AnilistMedia {
  bannerImage: string | null;
  duration: number | null;
  description: string | null;
  externalLinks: { site: string; url: string; type: string; isDisabled: boolean | null; icon: string | null }[];
  characters: {
    edges: {
      role: string;
      node: { name: { full: string }; image: { medium: string | null } | null };
      voiceActors: { name: { full: string } }[];
    }[];
  };
}

export interface AnilistDetail {
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterUrl: string | null;
  bannerUrl: string | null;
  overview: string | null;
  genres: string[];
  episodes: number | null;
  durationMinutes: number | null;
  voteAverage: number | null;
  characters: { name: string; character: string | null; photoUrl: string | null }[];
  streaming: { site: string; url: string; iconUrl: string | null }[];
}

/** AniList açıklamalarındaki <br>, <i> vb. etiketleri temizler. */
function stripHtml(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function getAnilistDetail(id: number): Promise<AnilistDetail> {
  const { Media: m } = await gql<{ Media: AnilistDetailRaw }>(DETAIL_QUERY, { id });

  // Aynı site birden çok kez gelebiliyor (ör. iki Crunchyroll linki) — ilkini al.
  const streaming: AnilistDetail["streaming"] = [];
  for (const l of m.externalLinks) {
    if (l.type !== "STREAMING" || l.isDisabled) continue;
    if (streaming.some((s) => s.site === l.site)) continue;
    streaming.push({ site: l.site, url: l.url, iconUrl: l.icon });
  }

  return {
    title: m.title.english ?? m.title.romaji ?? m.title.native ?? "",
    originalTitle: m.title.native ?? m.title.romaji,
    year: m.seasonYear ?? m.startDate?.year ?? null,
    posterUrl: m.coverImage?.large ?? null,
    bannerUrl: m.bannerImage,
    overview: m.description ? stripHtml(m.description) : null,
    genres: m.genres.map((g) => GENRES_TR[g]).filter(Boolean),
    episodes: m.episodes,
    durationMinutes: m.duration,
    voteAverage: m.averageScore ? m.averageScore / 10 : null,
    characters: m.characters.edges.map((e) => ({
      name: e.node.name.full,
      character: e.voiceActors[0]?.name.full ? `Seslendiren: ${e.voiceActors[0].name.full}` : null,
      photoUrl: e.node.image?.medium ?? null,
    })),
    streaming,
  };
}

// ---------------------------------------------------------------------------
// Bu sezonun animeleri

const SEASON_QUERY = `
query ($season: MediaSeason, $year: Int) {
  Page(perPage: 15) {
    media(season: $season, seasonYear: $year, type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) {
      id title { romaji english native } format seasonYear startDate { year }
      coverImage { large } genres averageScore popularity episodes
    }
  }
}`;

export async function anilistCurrentSeason(): Promise<CatalogItem[]> {
  const now = new Date();
  const m = now.getUTCMonth(); // 0-11
  const season = m < 3 ? "WINTER" : m < 6 ? "SPRING" : m < 9 ? "SUMMER" : "FALL";
  const data = await gql<{ Page: { media: AnilistMedia[] } }>(SEASON_QUERY, {
    season,
    year: now.getUTCFullYear(),
  });
  // Arama sonucuyla aynı biçime çevir (searchAnilist'in eşlemesi).
  return data.Page.media.map((m) => toAnilistItem(m));
}

// ---------------------------------------------------------------------------
// İçe aktarma: AniList kullanıcı listesi ve MyAnimeList kimlikleri

const MEDIA_FIELDS = `id idMal title { romaji english native } format seasonYear startDate { year }
  coverImage { large } genres averageScore popularity episodes`;

export type ImportStatus = "completed" | "in_progress" | "planned" | "dropped";

const LIST_STATUS: Record<string, ImportStatus> = {
  COMPLETED: "completed",
  CURRENT: "in_progress",
  REPEATING: "in_progress",
  PAUSED: "in_progress",
  PLANNING: "planned",
  DROPPED: "dropped",
};

/** Herkese açık AniList anime listesi (kullanıcı adıyla; giriş gerekmez). */
export async function anilistUserList(
  userName: string,
): Promise<{ item: CatalogItem; status: ImportStatus; rating: number | null }[]> {
  const data = await gql<{
    MediaListCollection: { lists: { entries: { status: string; score: number; media: AnilistMedia }[] }[] } | null;
  }>(
    `query ($u: String) {
      MediaListCollection(userName: $u, type: ANIME) {
        lists { entries { status score(format: POINT_10_DECIMAL) media { ${MEDIA_FIELDS} } } }
      }
    }`,
    { u: userName },
  );
  const entries = (data.MediaListCollection?.lists ?? []).flatMap((l) => l.entries);
  const seen = new Set<number>();
  return entries
    .filter((e) => !seen.has(e.media.id) && seen.add(e.media.id))
    .map((e) => ({
      item: toAnilistItem(e.media),
      status: LIST_STATUS[e.status] ?? "completed",
      rating: e.score > 0 ? Math.max(1, Math.min(10, Math.round(e.score))) : null,
    }));
}

/** MyAnimeList kimliklerinden AniList kayıtları (partiler hâlinde). */
export async function anilistByMalIds(malIds: number[]): Promise<Map<number, CatalogItem>> {
  const out = new Map<number, CatalogItem>();
  for (let i = 0; i < malIds.length; i += 50) {
    const ids = malIds.slice(i, i + 50);
    const data = await gql<{ Page: { media: (AnilistMedia & { idMal: number | null })[] } }>(
      `query ($ids: [Int]) { Page(perPage: 50) { media(idMal_in: $ids, type: ANIME) { ${MEDIA_FIELDS} } } }`,
      { ids },
    );
    for (const m of data.Page.media) if (m.idMal) out.set(m.idMal, toAnilistItem(m));
  }
  return out;
}

/** Takvim: animenin sıradaki bölümü (yayın günü, Türkiye saatine göre). */
/**
 * Takvim: önümüzdeki 90 günde yayınlanacak bölümler (yalnızca sıradaki değil, hepsi; en fazla 14).
 * Yayın takvimi yoksa başlangıç günü (yeni animeler).
 */
export async function anilistUpcomingEpisodes(
  id: number,
): Promise<{ kind: "episode" | "season"; date: string; label: string }[]> {
  const data = await gql<{
    Media: {
      airingSchedule: { nodes: { airingAt: number; episode: number }[] } | null;
      episodes: number | null;
      status: string | null;
      startDate: { year: number | null; month: number | null; day: number | null } | null;
    } | null;
  }>(
    `query ($id: Int) { Media(id: $id) {
      airingSchedule(notYetAired: true, perPage: 50) { nodes { airingAt episode } }
      episodes status startDate { year month day }
    } }`,
    { id },
  );
  const limit = Date.now() / 1000 + 90 * 86400;
  // Türkiye saati (UTC+3) ile gün.
  const toEp = (n: { airingAt: number; episode: number }) => ({
    date: new Date((n.airingAt + 3 * 3600) * 1000).toISOString().slice(0, 10),
    season: null,
    episode: n.episode,
  });
  const all = data.Media?.airingSchedule?.nodes ?? [];
  const nodes = all.filter((n) => n.airingAt <= limit);
  if (nodes.length) {
    const total = data.Media?.episodes;
    const last = total ? all.find((n) => n.episode === total) : undefined;
    // Günlük yayında yalnızca başlangıç / ara / dönüş / final (episodes.ts).
    return markEpisodes(nodes.map(toEp), last ? toEp(last) : null)
      .slice(0, 14)
      .map((e) => ({ kind: episodeKind(e), date: e.date, label: episodeLabel(e) }));
  }
  const s = data.Media?.startDate;
  if (data.Media?.status === "NOT_YET_RELEASED" && s?.year && s.month && s.day) {
    const date = `${s.year}-${String(s.month).padStart(2, "0")}-${String(s.day).padStart(2, "0")}`;
    return [{ kind: "season", date, label: "Yayına başlıyor" }];
  }
  return [];
}

export async function anilistNextEpisode(
  id: number,
): Promise<{ kind: "episode" | "season"; date: string; label: string } | null> {
  const data = await gql<{
    Media: {
      nextAiringEpisode: { airingAt: number; episode: number } | null;
      status: string | null;
      startDate: { year: number | null; month: number | null; day: number | null } | null;
    } | null;
  }>(
    `query ($id: Int) { Media(id: $id) { nextAiringEpisode { airingAt episode } status startDate { year month day } } }`,
    { id },
  );
  const n = data.Media?.nextAiringEpisode;
  if (!n) {
    // Henüz yayın takvimi açıklanmamış ama başlangıç günü belli olan yeni animeler.
    const s = data.Media?.startDate;
    if (data.Media?.status === "NOT_YET_RELEASED" && s?.year && s.month && s.day) {
      const date = `${s.year}-${String(s.month).padStart(2, "0")}-${String(s.day).padStart(2, "0")}`;
      return { kind: "season", date, label: "Yayına başlıyor" };
    }
    return null;
  }
  // Türkiye saati (UTC+3) ile gün.
  const date = new Date((n.airingAt + 3 * 3600) * 1000).toISOString().slice(0, 10);
  return n.episode === 1
    ? { kind: "season", date, label: "Yayına başlıyor" }
    : { kind: "episode", date, label: `${n.episode}. bölüm` };
}

/** Yakında: henüz başlamamış en popüler animeler (başlangıç tarihi biliniyorsa release_date ile). */
export async function anilistUpcoming(): Promise<CatalogItem[]> {
  const data = await gql<{ Page: { media: AnilistMedia[] } }>(
    `query {
      Page(perPage: 20) {
        media(status: NOT_YET_RELEASED, type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) {
          id title { romaji english native } format seasonYear startDate { year month day }
          coverImage { large } genres averageScore popularity episodes
        }
      }
    }`,
    {},
  );
  return data.Page.media.map((m) => {
    const item = toAnilistItem(m);
    const d = m.startDate;
    if (d?.year && d.month && d.day) {
      item.metadata.release_date = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    } else if (d?.year) {
      item.metadata.release_label = d.month ? `${d.month}/${d.year}` : String(d.year);
    }
    return item;
  });
}

/** Anime fragmanı (YouTube kimliği), varsa. */
export async function anilistTrailerKey(id: number): Promise<string | null> {
  const data = await gql<{ Media: { trailer: { id: string; site: string } | null } | null }>(
    `query ($id: Int) { Media(id: $id) { trailer { id site } } }`,
    { id },
  );
  const t = data.Media?.trailer;
  return t && t.site === "youtube" ? t.id : null;
}
