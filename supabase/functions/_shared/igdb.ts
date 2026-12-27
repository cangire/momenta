// IGDB (Twitch) istemcisi: oyun araması ve detayı. Token sunucuda alınır ve önbellekte tutulur.

import { nameMatchScore, titleMatchScore } from "./text.ts";
import type { CatalogItem, DatedRelease } from "./tmdb.ts";
import { L } from "./i18n.ts";
import { providerAlert } from "./provider-alert.ts";

const IMAGE = "https://images.igdb.com/igdb/image/upload";
const STEAM_SOURCE = 1; // external_game_source: Steam
const EROTIC_THEME = 42;
// Ana oyun, remake, remaster, genişletilmiş sürüm, port, bağımsız genişleme.
const GAME_TYPES = "(0,4,8,9,10,11)";

const GENRES_TR: Record<string, string> = {
  Adventure: "Macera",
  "Role-playing (RPG)": "Rol Yapma",
  Shooter: "Nişancı",
  Strategy: "Strateji",
  Simulator: "Simülasyon",
  Sport: "Spor",
  Racing: "Yarış",
  Puzzle: "Bulmaca",
  Platform: "Platform",
  Fighting: "Dövüş",
  Indie: "Bağımsız",
  Arcade: "Arcade",
  "Real Time Strategy (RTS)": "Gerçek Zamanlı Strateji",
  "Turn-based strategy (TBS)": "Sıra Tabanlı Strateji",
  Tactical: "Taktik",
  "Hack and slash/Beat 'em up": "Hack and Slash",
  Music: "Müzik",
  "Point-and-click": "Tıkla ve Oyna",
  "Card & Board Game": "Kart & Masa",
  MOBA: "MOBA",
  "Quiz/Trivia": "Bilgi Yarışması",
  Pinball: "Pinball",
  "Visual Novel": "Görsel Roman",
};

let cachedToken: { value: string; expiresAt: number } | null = null;

async function token(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const id = Deno.env.get("TWITCH_CLIENT_ID");
  const secret = Deno.env.get("TWITCH_CLIENT_SECRET");
  if (!id || !secret) throw new Error("TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET tanımlı değil");
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }),
  });
  await providerAlert("igdb", res);
  if (!res.ok) throw new Error(`Twitch token hatası: ${res.status}`);
  const d = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: d.access_token, expiresAt: Date.now() + d.expires_in * 1000 };
  return d.access_token;
}

async function igdb<T>(endpoint: string, body: string): Promise<T> {
  const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: "POST",
    headers: { "Client-ID": Deno.env.get("TWITCH_CLIENT_ID")!, Authorization: `Bearer ${await token()}` },
    body,
  });
  await providerAlert("igdb", res);
  if (!res.ok) throw new Error(`IGDB hatası: ${res.status}`);
  return (await res.json()) as T;
}

interface IgdbGame {
  id: number;
  name: string;
  first_release_date?: number;
  cover?: { image_id: string };
  genres?: { name: string }[];
  total_rating?: number;
  total_rating_count?: number;
  external_games?: { uid?: string; external_game_source?: number }[];
}

const escape = (s: string) => s.replace(/["\\]/g, "");

export interface IgdbSearchItem {
  item: CatalogItem;
  steamAppId: number | null;
  score: number;
}

/** Oyun araması: alaka = başlık eşleşmesi + puanlayan sayısı (ne kadar bilindiği). */
export async function searchIgdb(query: string, limit = 10): Promise<IgdbSearchItem[]> {
  const games = await igdb<IgdbGame[]>(
    "games",
    `search "${escape(query)}";
     fields ${GAME_FIELDS};
     where themes != (${EROTIC_THEME}) & game_type = ${GAME_TYPES} & version_parent = null;
     limit 50;`,
  );

  return games
    .map((g, index) => {
      const { item, steamAppId } = toGameItem(g);
      const score = titleMatchScore([g.name], query) + Math.log10((g.total_rating_count ?? 0) + 1) - index * 0.02;
      return { item, steamAppId, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

const GAME_FIELDS = `name, first_release_date, cover.image_id, genres.name, total_rating, total_rating_count,
  external_games.uid, external_games.external_game_source`;

function toGameItem(g: IgdbGame): { item: CatalogItem; steamAppId: number | null } {
  const steamUid = g.external_games?.find((e) => e.external_game_source === STEAM_SOURCE && e.uid)?.uid;
  const steamAppId = steamUid && /^\d+$/.test(steamUid) ? Number(steamUid) : null;
  const item: CatalogItem = {
    external_id: `game:${g.id}`,
    type: "game",
    title: g.name,
    original_title: null,
    year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
    poster_url: g.cover ? `${IMAGE}/t_cover_big/${g.cover.image_id}.jpg` : null,
    genres: (g.genres ?? []).map((x) => GENRES_TR[x.name] ?? x.name),
    metadata: {
      igdb_id: g.id,
      ...(steamAppId ? { steam_appid: steamAppId } : {}),
      vote_average: g.total_rating ? Math.round(g.total_rating) / 10 : null,
      vote_count: g.total_rating_count ?? 0,
    },
  };
  return { item, steamAppId };
}

export interface IgdbDetail {
  overview: string | null;
  backdropUrl: string | null;
  genres: string[];
  platforms: string[];
  developer: string | null;
  voteAverage: number | null;
}

export async function getIgdbDetail(id: number): Promise<IgdbDetail | null> {
  const [g] = await igdb<
    (IgdbGame & {
      summary?: string;
      artworks?: { image_id: string }[];
      screenshots?: { image_id: string }[];
      platforms?: { name: string; abbreviation?: string }[];
      involved_companies?: { developer: boolean; company: { name: string } }[];
    })[]
  >(
    "games",
    `fields summary, genres.name, total_rating, artworks.image_id, screenshots.image_id,
            platforms.name, platforms.abbreviation, involved_companies.developer, involved_companies.company.name;
     where id = ${id};`,
  );
  if (!g) return null;
  const art = g.artworks?.[0]?.image_id ?? g.screenshots?.[0]?.image_id;
  return {
    overview: g.summary?.trim() || null,
    backdropUrl: art ? `${IMAGE}/t_screenshot_big/${art}.jpg` : null,
    genres: (g.genres ?? []).map((x) => GENRES_TR[x.name] ?? x.name),
    platforms: (g.platforms ?? []).map((p) => p.abbreviation ?? p.name),
    developer: g.involved_companies?.find((c) => c.developer)?.company.name ?? null,
    voteAverage: g.total_rating ? Math.round(g.total_rating) / 10 : null,
  };
}

// ---------------------------------------------------------------------------
// Stüdyolar (geliştirici / yayıncı)

interface IgdbCompany {
  id: number;
  name: string;
  logo?: { image_id: string };
  developed?: number[];
  published?: number[];
  description?: string;
  start_date?: number;
}

export interface StudioResult {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  knownFor: string | null;
  score: number;
}

export async function searchIgdbCompanies(query: string): Promise<StudioResult[]> {
  const companies = await igdb<IgdbCompany[]>(
    "companies",
    `fields name, logo.image_id, developed, published;
     where name ~ *"${escape(query)}"* & developed != null;
     limit 20;`,
  );
  return companies
    .filter((c) => (c.developed?.length ?? 0) >= 3 && nameMatchScore(c.name, query) > 0)
    .map((c) => ({
      id: `igdb:${c.id}`,
      name: c.name,
      role: L("Stüdyo", "Studio"),
      photoUrl: c.logo ? `${IMAGE}/t_logo_med/${c.logo.image_id}.png` : null,
      knownFor: L("Oyun stüdyosu", "Game studio"),
      score: nameMatchScore(c.name, query) + Math.log10(c.developed!.length * 20 + 1),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
}

export interface StudioDetail {
  name: string;
  logoUrl: string | null;
  description: string | null;
  founded: string | null;
  developed: CatalogItem[];
  published: CatalogItem[];
}

export async function getIgdbCompany(id: number): Promise<StudioDetail | null> {
  const [c] = await igdb<IgdbCompany[]>(
    "companies",
    `fields name, logo.image_id, developed, published, description, start_date; where id = ${id};`,
  );
  if (!c) return null;

  const fetchGames = async (ids: number[] | undefined) => {
    if (!ids?.length) return [];
    const games = await igdb<IgdbGame[]>(
      "games",
      `fields ${GAME_FIELDS};
       where id = (${ids.slice(0, 300).join(",")}) & version_parent = null & game_type = ${GAME_TYPES};
       sort total_rating_count desc;
       limit 200;`,
    );
    return games.map((g) => toGameItem(g).item);
  };

  const developed = await fetchGames(c.developed);
  const devIds = new Set(developed.map((g) => g.external_id));
  const published = (await fetchGames(c.published)).filter((g) => !devIds.has(g.external_id));

  return {
    name: c.name,
    logoUrl: c.logo ? `${IMAGE}/t_logo_med/${c.logo.image_id}.png` : null,
    description: c.description?.trim() || null,
    founded: c.start_date ? String(new Date(c.start_date * 1000).getUTCFullYear()) : null,
    developed,
    published,
  };
}

/** Son 60 günde çıkmış, en çok beklenen (hype) oyunlar. */
export async function igdbRecentReleases(): Promise<CatalogItem[]> {
  const now = Math.floor(Date.now() / 1000);
  const from = now - 60 * 86400;
  const games = await igdb<IgdbGame[]>(
    "games",
    `fields ${GAME_FIELDS}, hypes;
     where first_release_date > ${from} & first_release_date < ${now} & version_parent = null
       & game_type = ${GAME_TYPES} & themes != (${EROTIC_THEME}) & hypes > 0;
     sort hypes desc;
     limit 15;`,
  );
  return games.map((g) => toGameItem(g).item);
}

/** IGDB'nin benzer oyunları (öneri motoru için). */
export async function igdbSimilar(id: number): Promise<CatalogItem[]> {
  const [g] = await igdb<{ similar_games?: number[] }[]>("games", `fields similar_games; where id = ${id};`);
  const ids = (g?.similar_games ?? []).slice(0, 10);
  if (ids.length === 0) return [];
  const games = await igdb<IgdbGame[]>(
    "games",
    `fields ${GAME_FIELDS}; where id = (${ids.join(",")}) & themes != (${EROTIC_THEME}); limit 10;`,
  );
  return games.map((x) => toGameItem(x).item);
}

/** Steam uygulama kimliğinden IGDB oyun kimliği (Steam'den içe aktarılan oyunlar için). */
export async function igdbIdForSteam(appId: number): Promise<number | null> {
  const rows = await igdb<{ game?: number }[]>(
    "external_games",
    `fields game; where uid = "${appId}" & external_game_source = ${STEAM_SOURCE}; limit 1;`,
  );
  return rows[0]?.game ?? null;
}

/** Takvim: oyunun çıkış tarihi (yalnızca gelecekteyse). */
export async function igdbReleaseDate(id: number): Promise<string | null> {
  const [g] = await igdb<{ first_release_date?: number }[]>("games", `fields first_release_date; where id = ${id};`);
  if (!g?.first_release_date) return null;
  return new Date(g.first_release_date * 1000).toISOString().slice(0, 10);
}

/** Yakında: çıkışı gelecekte olan en çok beklenen (hype) oyunlar. Yıl / çeyrek sonu tarihleri tahminidir. */
export async function igdbUpcoming(): Promise<CatalogItem[]> {
  const now = Math.floor(Date.now() / 1000);
  const games = await igdb<IgdbGame[]>(
    "games",
    `fields ${GAME_FIELDS}, hypes;
     where first_release_date > ${now} & version_parent = null
       & game_type = ${GAME_TYPES} & themes != (${EROTIC_THEME}) & hypes > 0;
     sort hypes desc;
     limit 20;`,
  );
  return games.map((g) => {
    const item = toGameItem(g).item;
    if (g.first_release_date) {
      const date = new Date(g.first_release_date * 1000).toISOString().slice(0, 10);
      if (/-(12-31|03-31|06-30|09-30)$/.test(date)) item.metadata.release_label = `Tahmini: ${date.slice(0, 4)}`;
      else item.metadata.release_date = date;
    }
    return item;
  });
}

/** Bundan az bekleyeni olan oyun neredeyse hiç bilinmiyor. */
const MIN_HYPES = 5;

/** Aralıkta çıkan en çok beklenen (hype) oyunlar. Yıl / çeyrek sonu gelecek tarihler tahmini olduğu için elenir. */
export async function igdbReleasedBetween(from: string, to: string, today: string): Promise<DatedRelease[]> {
  const start = Date.parse(`${from}T00:00:00Z`) / 1000;
  const end = Date.parse(`${to}T00:00:00Z`) / 1000 + 86400;
  const games = await igdb<IgdbGame[]>(
    "games",
    `fields ${GAME_FIELDS}, hypes;
     where first_release_date >= ${start} & first_release_date < ${end} & version_parent = null
       & game_type = ${GAME_TYPES} & themes != (${EROTIC_THEME}) & hypes >= ${MIN_HYPES};
     sort hypes desc;
     limit 20;`,
  );
  return games.flatMap((g) => {
    if (!g.first_release_date) return [];
    const date = new Date(g.first_release_date * 1000).toISOString().slice(0, 10);
    if (date > today && /-(12-31|03-31|06-30|09-30)$/.test(date)) return [];
    return [{ item: toGameItem(g).item, date, label: "release" as const }];
  });
}

/** Oyun fragmanı (YouTube kimliği): adında "trailer" geçen önce. */
export async function igdbTrailerKey(id: number): Promise<string | null> {
  const [g] = await igdb<{ videos?: { video_id: string; name?: string }[] }[]>(
    "games",
    `fields videos.video_id, videos.name; where id = ${id};`,
  );
  const vids = g?.videos ?? [];
  return (vids.find((v) => /trailer/i.test(v.name ?? "")) ?? vids[0])?.video_id ?? null;
}

/** Keşif: Türkçe tür / tema adı → IGDB tür (genres) ya da tema (themes) kimliği. */
const DISCOVER_IGDB: Record<string, { genre?: number; theme?: number }> = {
  Aksiyon: { theme: 1 },
  Macera: { genre: 31 },
  "Rol Yapma": { genre: 12 },
  Nişancı: { genre: 5 },
  Strateji: { genre: 15 },
  Simülasyon: { genre: 13 },
  Spor: { genre: 14 },
  Yarış: { genre: 10 },
  Bulmaca: { genre: 9 },
  Platform: { genre: 8 },
  Dövüş: { genre: 4 },
  Bağımsız: { genre: 32 },
  Taktik: { genre: 24 },
  "Hack and Slash": { genre: 25 },
  "Görsel Roman": { genre: 34 },
  "Kart & Masa": { genre: 35 },
  Fantastik: { theme: 17 },
  "Bilim Kurgu": { theme: 18 },
  Korku: { theme: 19 },
  Gerilim: { theme: 20 },
  "Hayatta Kalma": { theme: 21 },
  Tarih: { theme: 22 },
  Gizlilik: { theme: 23 },
  Komedi: { theme: 27 },
  Savaş: { theme: 39 },
  "Açık Dünya": { theme: 38 },
  Gizem: { theme: 43 },
};

export const igdbDiscoverGenres = () => Object.keys(DISCOVER_IGDB);

/** Yazmadan keşif (oyun): tür / tema, yıl, en düşük puan, sıralama. */
export async function igdbDiscover(p: {
  genres: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number;
  sort: string;
  page: number;
}): Promise<CatalogItem[]> {
  const now = Math.floor(Date.now() / 1000);
  const g = p.genres.map((x) => DISCOVER_IGDB[x]).filter(Boolean);
  const genreIds = g.map((x) => x.genre).filter((x): x is number => !!x);
  const themeIds = g.map((x) => x.theme).filter((x): x is number => !!x);
  const or = [
    genreIds.length ? `genres = (${genreIds.join(",")})` : "",
    themeIds.length ? `themes = (${themeIds.join(",")})` : "",
  ].filter(Boolean);
  const where = [
    `version_parent = null`,
    `game_type = ${GAME_TYPES}`,
    `themes != (${EROTIC_THEME})`,
    `first_release_date < ${now}`,
    or.length ? `(${or.join(" | ")})` : "",
    p.yearFrom ? `first_release_date >= ${Math.floor(Date.UTC(p.yearFrom, 0, 1) / 1000)}` : "",
    p.yearTo ? `first_release_date < ${Math.floor(Date.UTC(p.yearTo + 1, 0, 1) / 1000)}` : "",
    p.minRating ? `total_rating >= ${p.minRating * 10}` : "",
    // Az oylu puanlar listeyi doldurmasın.
    p.sort === "rating" || p.minRating ? `total_rating_count >= 20` : `total_rating_count >= 3`,
  ].filter(Boolean);
  const sort =
    p.sort === "rating" ? "total_rating desc" : p.sort === "newest" ? "first_release_date desc" : "total_rating_count desc";
  const page = Math.min(Math.max(p.page, 1), 20);
  const games = await igdb<IgdbGame[]>(
    "games",
    `fields ${GAME_FIELDS}; where ${where.join(" & ")}; sort ${sort}; limit 20; offset ${(page - 1) * 20};`,
  );
  return games.map((x) => toGameItem(x).item);
}
