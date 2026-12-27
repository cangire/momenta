// AniList GraphQL istemcisi — anahtar gerektirmez. Limit: dakikada ~30 istek (IP başına).

import type { CatalogItem, DatedRelease } from "./tmdb.ts";
import { normalize, titleMatchScore } from "./text.ts";
import { episodeKind, episodeLabel, markEpisodes, type Aired } from "./episodes.ts";
import { providerAlert } from "./provider-alert.ts";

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

export interface AnilistMedia {
  id: number;
  /** ANIME | MANGA (MANGA türünde biçim MANGA / ONE_SHOT / NOVEL). */
  type?: string | null;
  title: AnilistTitle;
  format: string | null;
  status?: string | null;
  chapters?: number | null;
  volumes?: number | null;
  countryOfOrigin?: string | null;
  staff?: { edges: { role: string; node: { name: { full: string } } }[] } | null;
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
  await providerAlert("anilist", res);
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

/** Manga ve novel alanları (arama, vitrin, takvim için ortak). */
const READ_FIELDS = `id type title { romaji english native } format status chapters volumes countryOfOrigin
  startDate { year month day } coverImage { large } genres averageScore popularity
  staff(perPage: 4, sort: [RELEVANCE]) { edges { role node { name { full } } } }`;

const SEARCH_ALL_QUERY = `
query ($q: String) {
  anime: Page(perPage: 12) {
    media(search: $q, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id title { romaji english native } format seasonYear startDate { year }
      coverImage { large } genres averageScore popularity episodes
    }
  }
  reads: Page(perPage: 12) {
    media(search: $q, type: MANGA, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${READ_FIELDS} }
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

function toSearchItem(m: AnilistMedia, index: number, query: string): AnilistSearchItem {
  const year = m.seasonYear ?? m.startDate?.year ?? null;
  const titles = [m.title.english, m.title.romaji, m.title.native].filter((t): t is string => !!t);
  const item = toAnilistItem(m);
  const score = titleMatchScore(titles, query) + Math.log10((m.popularity ?? 0) / 25 + 1) - index * 0.05;
  return { anilistId: m.id, titles, year, item, score };
}

/**
 * Anime + manga / novel araması tek istekte (AniList IP başına dakikada ~30 istek kabul ediyor).
 * Okunan seriler biraz geri çekilir: "one piece" → önce anime, sonra manga.
 */
export async function searchAnilistAll(
  query: string,
): Promise<{ anime: AnilistSearchItem[]; reads: AnilistSearchItem[] }> {
  const data = await gql<{ anime: { media: AnilistMedia[] }; reads: { media: AnilistMedia[] } }>(SEARCH_ALL_QUERY, {
    q: query,
  });
  return {
    anime: data.anime.media.map((m, i) => toSearchItem(m, i, query)),
    reads: data.reads.media
      .map((m, i) => toSearchItem(m, i, query))
      .map((r) => ({ ...r, score: r.score - 0.3 })),
  };
}

/** AniList biçimi → Momenta türü: NOVEL novel, diğer MANGA biçimleri manga. */
export function readTypeOf(format: string | null | undefined): "manga" | "novel" {
  return format === "NOVEL" ? "novel" : "manga";
}

/** Manga biçimi: Kore → manhwa, Çin / Tayvan → manhua. */
function readFormatOf(m: AnilistMedia): string {
  if (m.format === "NOVEL") return "novel";
  if (m.format === "ONE_SHOT") return "one_shot";
  if (m.countryOfOrigin === "KR") return "manhwa";
  if (m.countryOfOrigin === "CN" || m.countryOfOrigin === "TW") return "manhua";
  return "manga";
}

const PUBLISH_STATUS: Record<string, string> = {
  RELEASING: "releasing",
  FINISHED: "finished",
  HIATUS: "hiatus",
  CANCELLED: "cancelled",
  NOT_YET_RELEASED: "not_yet_released",
};

/** AniList yapım ekibi rolü → Türkçe rol (yanıtta istek diline çevrilir); okuma serileri için. */
function staffRole(role: string): string | null {
  const r = role.replace(/\s*\(.*\)\s*$/, "").trim();
  if (r === "Story & Art") return "Yazar ve çizer";
  if (r === "Story") return "Yazar";
  if (r === "Art") return "Çizer";
  if (r === "Original Creator" || r === "Original Story") return "Orijinal eser";
  if (r === "Illustration") return "İllüstratör";
  return null;
}

function staffOf(m: AnilistMedia): { name: string; role: string }[] {
  const out: { name: string; role: string }[] = [];
  for (const e of m.staff?.edges ?? []) {
    const role = staffRole(e.role);
    if (!role || out.some((o) => o.name === e.node.name.full)) continue;
    out.push({ name: e.node.name.full, role });
  }
  return out.slice(0, 4);
}

const pad = (n: number) => String(n).padStart(2, "0");

export function toAnilistItem(m: AnilistMedia): CatalogItem {
  if (m.type === "MANGA") {
    const type = readTypeOf(m.format);
    const staff = staffOf(m);
    const d = m.startDate;
    return {
      external_id: `${type}:${m.id}`,
      type,
      title: m.title.english ?? m.title.romaji ?? m.title.native ?? "",
      original_title: m.title.native ?? m.title.romaji,
      year: d?.year ?? null,
      poster_url: m.coverImage?.large ?? null,
      genres: m.genres.map((g) => GENRES_TR[g]).filter(Boolean),
      metadata: {
        anilist_id: m.id,
        anilist_format: m.format,
        read_format: readFormatOf(m),
        publish_status: PUBLISH_STATUS[m.status ?? ""] ?? null,
        chapters: m.chapters ?? null,
        volumes: m.volumes ?? null,
        // Yazar filtresi ve kapak alt yazısı için (kitaplardaki gibi).
        authors: staff.map((s) => s.name),
        staff,
        vote_average: m.averageScore ? m.averageScore / 10 : null,
        vote_count: Math.round((m.popularity ?? 0) / 25),
        ...(m.status === "NOT_YET_RELEASED" && d?.year && d.month && d.day
          ? { release_date: `${d.year}-${pad(d.month)}-${pad(d.day)}` }
          : {}),
      },
    };
  }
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
query ($id: Int, $type: MediaType) {
  Media(id: $id, type: $type) {
    id title { romaji english native } format seasonYear startDate { year }
    coverImage { large } bannerImage genres averageScore popularity episodes duration
    description(asHtml: false)
    status chapters volumes countryOfOrigin nextAiringEpisode { airingAt episode }
    staff(perPage: 8, sort: [RELEVANCE]) { edges { role node { name { full } } } }
    externalLinks { site url type isDisabled icon language }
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
  nextAiringEpisode?: { airingAt: number; episode: number } | null;
  bannerImage: string | null;
  duration: number | null;
  description: string | null;
  externalLinks: {
    site: string;
    url: string;
    type: string;
    isDisabled: boolean | null;
    icon: string | null;
    language: string | null;
  }[];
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
  /** Anime: yayınlanan son bölüm ve sıradaki (AniList'te her sezon ayrı kayıt: hep 1. sezon). */
  aired: Aired | null;
  durationMinutes: number | null;
  voteAverage: number | null;
  characters: { name: string; character: string | null; photoUrl: string | null }[];
  streaming: { site: string; url: string; iconUrl: string | null }[];
  /** Manga / novel alanları. */
  readFormat: string | null;
  publishStatus: string | null;
  chapters: number | null;
  volumes: number | null;
  staff: { name: string; role: string }[];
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

/** Okuma linklerinde öncelik: dil belirtilmemiş, İngilizce, Türkçe; diğer diller (Tayca MANGA Plus vb.) atlanır. */
const READ_LANGS = [null, "English", "Turkish"];

function airedOf(m: AnilistDetailRaw): Aired | null {
  const n = m.nextAiringEpisode;
  if (n) {
    return {
      last: n.episode > 1 ? { season: 1, episode: n.episode - 1 } : null,
      next: { season: 1, episode: n.episode, date: new Date(n.airingAt * 1000).toISOString().slice(0, 10) },
    };
  }
  return m.status === "FINISHED" && m.episodes ? { last: { season: 1, episode: m.episodes }, next: null } : null;
}

export async function getAnilistDetail(id: number, kind: "anime" | "read" = "anime"): Promise<AnilistDetail> {
  const read = kind === "read";
  const { Media: m } = await gql<{ Media: AnilistDetailRaw }>(DETAIL_QUERY, { id, type: read ? "MANGA" : "ANIME" });

  // Aynı site birden çok kez gelebiliyor (ör. iki Crunchyroll linki) — ilkini al.
  // Mangada aynı site her dil için ayrı link verir (MANGA Plus İngilizce / Tayca…): uygun dildekini al.
  const links = read
    ? m.externalLinks
        .filter((l) => READ_LANGS.includes(l.language))
        .sort((a, b) => READ_LANGS.indexOf(a.language) - READ_LANGS.indexOf(b.language))
    : m.externalLinks;
  const streaming: AnilistDetail["streaming"] = [];
  for (const l of links) {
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
    aired: read ? null : airedOf(m),
    durationMinutes: m.duration,
    voteAverage: m.averageScore ? m.averageScore / 10 : null,
    characters: m.characters.edges.map((e) => ({
      name: e.node.name.full,
      // Okuma serilerinde seslendiren yok: rolü (yanıtta istek diline çevrilir).
      character: read
        ? e.role === "MAIN"
          ? "Ana karakter"
          : "Yan karakter"
        : e.voiceActors[0]?.name.full
          ? `Seslendiren: ${e.voiceActors[0].name.full}`
          : null,
      photoUrl: e.node.image?.medium ?? null,
    })),
    streaming,
    readFormat: read ? readFormatOf(m) : null,
    publishStatus: read ? (PUBLISH_STATUS[m.status ?? ""] ?? null) : null,
    chapters: m.chapters ?? null,
    volumes: m.volumes ?? null,
    staff: read ? staffOf(m) : [],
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

const UPCOMING_QUERY = `
query ($type: MediaType, $formats: [MediaFormat]) {
  Page(perPage: 20) {
    media(status: NOT_YET_RELEASED, type: $type, format_in: $formats, isAdult: false, sort: [POPULARITY_DESC]) {
      ${READ_FIELDS} seasonYear episodes
    }
  }
}`;

/** Yakında sorgusunun değişkenleri (ayrı: test edilebilsin). */
export function anilistUpcomingVars(kind: "anime" | "manga" | "novel") {
  return {
    type: kind === "anime" ? "ANIME" : "MANGA",
    formats: kind === "novel" ? ["NOVEL"] : kind === "manga" ? ["MANGA", "ONE_SHOT"] : undefined,
  };
}

/**
 * Yakında: henüz başlamamış en popüler animeler / mangalar / novel'lar (başlangıç tarihi biliniyorsa release_date,
 * yalnızca ay / yıl biliniyorsa release_label ile).
 */
export async function anilistUpcoming(kind: "anime" | "manga" | "novel" = "anime"): Promise<CatalogItem[]> {
  const data = await gql<{ Page: { media: AnilistMedia[] } }>(UPCOMING_QUERY, anilistUpcomingVars(kind));
  // Bayat kayıtlar (ör. 2025'te başlayacağı yazıp hâlâ "çıkmadı" görünenler) elenir.
  const thisYear = new Date().getUTCFullYear();
  return data.Page.media.filter((m) => !m.startDate?.year || m.startDate.year >= thisYear).map((m) => {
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

/** Bir haftada en fazla bu kadar sayfa (50'şer bölüm); olağan bir hafta 2 sayfa. */
const AIRING_PAGES = 4;

/** Aralıkta (Türkiye günleriyle) yayınlanan anime bölümleri; en bilinenler önce. */
export async function anilistAiring(from: string, to: string): Promise<DatedRelease[]> {
  const day = (d: string) => Date.parse(`${d}T00:00:00+03:00`) / 1000;
  const found: { airingAt: number; episode: number; media: AnilistMedia & { isAdult?: boolean } }[] = [];
  for (let page = 1; page <= AIRING_PAGES; page++) {
    const { Page } = await gql<{ Page: { pageInfo: { hasNextPage: boolean }; airingSchedules: typeof found } }>(
      `query ($page: Int, $from: Int, $to: Int) { Page(page: $page, perPage: 50) {
        pageInfo { hasNextPage }
        airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) {
          airingAt episode media { isAdult ${MEDIA_FIELDS} }
        }
      } }`,
      { page, from: day(from) - 1, to: day(to) + 86400 },
    );
    found.push(...Page.airingSchedules);
    if (!Page.pageInfo.hasNextPage) break;
  }
  return found
    .filter((a) => a.media && !a.media.isAdult)
    .sort((a, b) => (b.media.popularity ?? 0) - (a.media.popularity ?? 0) || b.episode - a.episode)
    .map((a) => {
      const total = a.media.episodes;
      return {
        item: toAnilistItem(a.media),
        date: new Date((a.airingAt + 3 * 3600) * 1000).toISOString().slice(0, 10),
        // Tek bölümlük yapım (film, özel bölüm) "1. bölüm" değil, çıkıştır.
        ...(total === 1
          ? { label: "release" as const }
          : a.episode === 1
            ? { label: "series" as const }
            : { label: a.episode === total ? ("finale" as const) : ("episode" as const), episode: a.episode }),
      };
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

// ---------------------------------------------------------------------------
// Manga ve novel: vitrin ve takvim

/** Vitrin: AniList'te şu an popülerleşen mangalar (manhwa / manhua dahil) ya da noveller. */
export async function anilistTrendingReads(kind: "manga" | "novel"): Promise<CatalogItem[]> {
  const data = await gql<{ Page: { media: AnilistMedia[] } }>(
    `query ($formats: [MediaFormat]) {
      Page(perPage: 15) {
        media(type: MANGA, format_in: $formats, isAdult: false, sort: [TRENDING_DESC, POPULARITY_DESC]) {
          ${READ_FIELDS}
        }
      }
    }`,
    { formats: kind === "novel" ? ["NOVEL"] : ["MANGA", "ONE_SHOT"] },
  );
  return data.Page.media.map((m) => toAnilistItem(m));
}

/**
 * Takvim: manga / novel. AniList okuma serilerinde bölüm ya da cilt takvimi vermiyor; yalnızca henüz başlamamış
 * serilerin başlangıç günü (tam tarih biliniyorsa) takvime girer.
 */
export async function anilistReadEvents(id: number): Promise<{ kind: "release"; date: string; label: string }[]> {
  const data = await gql<{
    Media: { status: string | null; startDate: { year: number | null; month: number | null; day: number | null } | null } | null;
  }>(`query ($id: Int) { Media(id: $id, type: MANGA) { status startDate { year month day } } }`, { id });
  const s = data.Media?.startDate;
  if (data.Media?.status !== "NOT_YET_RELEASED" || !s?.year || !s.month || !s.day) return [];
  return [{ kind: "release", date: `${s.year}-${pad(s.month)}-${pad(s.day)}`, label: "Yayına başlıyor" }];
}

/** Öneriler: bir manga / novel için AniList kullanıcı önerileri (yalnızca okuma serileri). */
export async function anilistReadRecommendations(id: number): Promise<CatalogItem[]> {
  const data = await gql<{
    Media: { recommendations: { nodes: { mediaRecommendation: AnilistMedia | null }[] } } | null;
  }>(
    `query ($id: Int) {
      Media(id: $id, type: MANGA) {
        recommendations(perPage: 12, sort: [RATING_DESC]) { nodes { mediaRecommendation { ${READ_FIELDS} isAdult } } }
      }
    }`,
    { id },
  );
  return (data.Media?.recommendations.nodes ?? [])
    .map((n) => n.mediaRecommendation)
    .filter((m): m is AnilistMedia => !!m && m.type === "MANGA" && !(m as { isAdult?: boolean }).isAdult)
    .map((m) => toAnilistItem(m));
}

/** Keşif için AniList türleri (Türkçe adlarıyla). */
export const anilistDiscoverGenres = () => Object.values(GENRES_TR);
const GENRES_EN = Object.fromEntries(Object.entries(GENRES_TR).map(([en, tr]) => [tr, en]));

const DISCOVER_QUERY = `
query ($page: Int, $type: MediaType, $formats: [MediaFormat], $genres: [String], $from: FuzzyDateInt,
       $to: FuzzyDateInt, $score: Int, $sort: [MediaSort], $country: CountryCode) {
  Page(page: $page, perPage: 20) {
    media(type: $type, format_in: $formats, genre_in: $genres, startDate_greater: $from, startDate_lesser: $to,
          averageScore_greater: $score, sort: $sort, countryOfOrigin: $country, isAdult: false) {
      ${READ_FIELDS} seasonYear episodes
    }
  }
}`;

/** Keşifte sunulan yapım ülkeleri (anime / manga / novel): Japonya, Kore (manhwa), Çin (manhua), Tayvan. */
export const ANILIST_DISCOVER_COUNTRIES = ["JP", "KR", "CN", "TW"];

const COUNTRY_QUERY = `
query ($type: MediaType, $formats: [MediaFormat], $genres: [String], $from: FuzzyDateInt, $to: FuzzyDateInt,
       $score: Int, $country: CountryCode) {
  Page(page: 1, perPage: 1) {
    media(type: $type, format_in: $formats, genre_in: $genres, startDate_greater: $from, startDate_lesser: $to,
          averageScore_greater: $score, countryOfOrigin: $country, isAdult: false) { id }
  }
}`;

type AnilistDiscoverParams = {
  genres: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number;
  sort: string;
  page: number;
  country?: string | null;
};

/** AniList keşif değişkenleri (ayrı: test edilebilsin). */
export function anilistDiscoverVars(kind: "anime" | "manga" | "novel", p: AnilistDiscoverParams) {
  const genres = p.genres.map((g) => GENRES_EN[g]).filter(Boolean);
  return {
    page: Math.min(Math.max(p.page, 1), 20),
    type: kind === "anime" ? "ANIME" : "MANGA",
    formats: kind === "novel" ? ["NOVEL"] : kind === "manga" ? ["MANGA", "ONE_SHOT"] : undefined,
    genres: genres.length ? genres : undefined,
    from: p.yearFrom ? p.yearFrom * 10000 : undefined,
    to: p.yearTo ? (p.yearTo + 1) * 10000 : undefined,
    // AniList 100 üzerinden; "8+" → 79'dan büyük.
    score: p.minRating ? p.minRating * 10 - 1 : undefined,
    sort: p.sort === "rating" ? ["SCORE_DESC"] : p.sort === "newest" ? ["START_DATE_DESC"] : ["POPULARITY_DESC"],
    country: p.country && ANILIST_DISCOVER_COUNTRIES.includes(p.country) ? p.country : undefined,
  };
}

const anilistCountryCache = new Map<string, { at: number; list: string[] }>();

/** Seçili tür / alt tür / yıl / puanla sonucu olan ülkeler; 6 saat önbellekte. */
export async function anilistCountryOptions(
  kind: "anime" | "manga" | "novel",
  p: AnilistDiscoverParams,
): Promise<string[]> {
  const { page: _page, sort: _sort, country: _country, ...vars } = anilistDiscoverVars(kind, { ...p, country: null });
  const cacheKey = JSON.stringify([kind, vars]);
  const hit = anilistCountryCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.list;
  const found = await Promise.all(
    ANILIST_DISCOVER_COUNTRIES.map((country) =>
      gql<{ Page: { media: { id: number }[] } }>(COUNTRY_QUERY, { ...vars, country })
        .then((d) => d.Page.media.length > 0)
        .catch(() => true), // Hata: ülke gizlenmesin.
    ),
  );
  const list = ANILIST_DISCOVER_COUNTRIES.filter((_, i) => found[i]);
  anilistCountryCache.set(cacheKey, { at: Date.now(), list });
  return list;
}

/** Yazmadan keşif (anime / manga / novel): tür, yıl, en düşük puan, sıralama. */
export async function anilistDiscover(
  kind: "anime" | "manga" | "novel",
  p: AnilistDiscoverParams,
): Promise<CatalogItem[]> {
  const data = await gql<{ Page: { media: AnilistMedia[] } }>(DISCOVER_QUERY, anilistDiscoverVars(kind, p));
  // AniList, anime sonuçlarında type alanını "ANIME" döndürür; toAnilistItem MANGA dışını anime sayar.
  return data.Page.media.map(toAnilistItem);
}
