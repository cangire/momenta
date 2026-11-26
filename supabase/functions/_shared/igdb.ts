// IGDB (Twitch) istemcisi: oyun araması ve detayı. Token sunucuda alınır ve önbellekte tutulur.

import { titleMatchScore } from "./text.ts";
import type { CatalogItem } from "./tmdb.ts";

const IMAGE = "https://images.igdb.com/igdb/image/upload";
const STEAM_SOURCE = 1; // external_game_source: Steam
const EROTIC_THEME = 42;
// Ana oyun, remake, remaster, genişletilmiş sürüm, port, bağımsız genişleme.
const GAME_TYPES = "(0,4,8,9,10,11)";

const GENRES_TR: Record<string, string> = {
  Adventure: "Macera", "Role-playing (RPG)": "Rol Yapma", Shooter: "Nişancı", Strategy: "Strateji",
  Simulator: "Simülasyon", Sport: "Spor", Racing: "Yarış", Puzzle: "Bulmaca", Platform: "Platform",
  Fighting: "Dövüş", Indie: "Bağımsız", Arcade: "Arcade", "Real Time Strategy (RTS)": "Gerçek Zamanlı Strateji",
  "Turn-based strategy (TBS)": "Sıra Tabanlı Strateji", Tactical: "Taktik",
  "Hack and slash/Beat 'em up": "Hack and Slash", Music: "Müzik", "Point-and-click": "Tıkla ve Oyna",
  "Card & Board Game": "Kart & Masa", MOBA: "MOBA", "Quiz/Trivia": "Bilgi Yarışması", Pinball: "Pinball",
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
     fields name, first_release_date, cover.image_id, genres.name, total_rating, total_rating_count,
            external_games.uid, external_games.external_game_source;
     where themes != (${EROTIC_THEME}) & game_type = ${GAME_TYPES} & version_parent = null;
     limit 50;`,
  );

  return games
    .map((g, index) => {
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
      const score =
        titleMatchScore([g.name], query) + Math.log10((g.total_rating_count ?? 0) + 1) - index * 0.02;
      return { item, steamAppId, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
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
