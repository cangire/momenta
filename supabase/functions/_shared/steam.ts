// Steam Web API + OpenID 2.0 yardımcıları.

import type { CatalogItem } from "./tmdb.ts";

const OPENID_ENDPOINT = "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";
const STEAM_ID_RE = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

function apiKey(): string {
  const key = Deno.env.get("STEAM_WEB_API_KEY");
  if (!key) throw new Error("STEAM_WEB_API_KEY tanımlı değil");
  return key;
}

/** Kullanıcıyı Steam giriş sayfasına gönderecek URL. */
export function buildOpenIdUrl(returnTo: string, realm: string): string {
  const url = new URL(OPENID_ENDPOINT);
  url.searchParams.set("openid.ns", OPENID_NS);
  url.searchParams.set("openid.mode", "checkid_setup");
  url.searchParams.set("openid.return_to", returnTo);
  url.searchParams.set("openid.realm", realm);
  url.searchParams.set("openid.identity", `${OPENID_NS}/identifier_select`);
  url.searchParams.set("openid.claimed_id", `${OPENID_NS}/identifier_select`);
  return url.toString();
}

/**
 * Steam'in geri dönüşünü Steam'e sorarak doğrular (imza bizde kontrol edilmez, Steam onaylar).
 * Geçerliyse 17 haneli SteamID64 döner.
 */
export async function verifyOpenId(params: URLSearchParams, expectedReturnTo: string): Promise<string | null> {
  if (params.get("openid.mode") !== "id_res") return null;
  const returnTo = params.get("openid.return_to") ?? "";
  if (!returnTo.startsWith(expectedReturnTo)) return null;
  const match = STEAM_ID_RE.exec(params.get("openid.claimed_id") ?? "");
  if (!match) return null;

  const body = new URLSearchParams();
  for (const [k, v] of params) if (k.startsWith("openid.")) body.set(k, v);
  body.set("openid.mode", "check_authentication");
  const res = await fetch(OPENID_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await res.text();
  return /is_valid\s*:\s*true/.test(text) ? match[1] : null;
}

export interface SteamProfile {
  steamId: string;
  name: string;
  avatarUrl: string | null;
}

export async function getSteamProfile(steamId: string): Promise<SteamProfile | null> {
  const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${apiKey()}&steamids=${steamId}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    response: { players: { steamid: string; personaname: string; avatarfull?: string }[] };
  };
  const p = data.response.players[0];
  return p ? { steamId: p.steamid, name: p.personaname, avatarUrl: p.avatarfull ?? null } : null;
}

export interface SteamOwnedGame {
  appid: number;
  name: string;
  playtime_forever: number;
  playtime_2weeks?: number;
  rtime_last_played?: number;
}

/**
 * Kullanıcının sahip olduğu oyunlar. Steam'de "Oyun ayrıntıları" gizliyse boş cevap döner → null.
 */
export async function getOwnedGames(steamId: string): Promise<SteamOwnedGame[] | null> {
  const url = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
  url.searchParams.set("key", apiKey());
  url.searchParams.set("steamid", steamId);
  url.searchParams.set("include_appinfo", "1");
  url.searchParams.set("include_played_free_games", "1");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Steam hatası: ${res.status}`);
  const data = (await res.json()) as { response: { game_count?: number; games?: SteamOwnedGame[] } };
  if (data.response.game_count === undefined) return null;
  return data.response.games ?? [];
}

const STEAM_CDN = "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps";

export function steamGameToCatalogItem(g: SteamOwnedGame): CatalogItem {
  return {
    external_id: `game:${g.appid}`,
    type: "game",
    title: g.name,
    original_title: null,
    year: null,
    // Steam kütüphanesindeki dikey kapak (2:3) — diğer posterlerle aynı oran.
    poster_url: `${STEAM_CDN}/${g.appid}/library_600x900.jpg`,
    genres: [],
    metadata: {
      steam_appid: g.appid,
      header_url: `${STEAM_CDN}/${g.appid}/header.jpg`,
      store_url: `https://store.steampowered.com/app/${g.appid}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Mağaza detayı (anahtarsız, Türkçe içerik + Türkiye fiyatı)

export interface SteamStoreDetail {
  name: string;
  overview: string | null;
  backdropUrl: string | null;
  genres: string[];
  year: number | null;
  score: number | null;
  isFree: boolean;
  price: { amount: number; currency: string; discountPercent: number } | null;
  storeUrl: string;
}

export async function getSteamStoreDetail(appId: number): Promise<SteamStoreDetail | null> {
  const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&cc=tr&l=turkish`);
  if (!res.ok) return null;
  const json = (await res.json()) as Record<
    string,
    {
      success: boolean;
      data?: {
        name: string;
        short_description?: string;
        background_raw?: string;
        header_image?: string;
        genres?: { description: string }[];
        release_date?: { date?: string };
        metacritic?: { score: number };
        is_free?: boolean;
        price_overview?: { currency: string; final: number; discount_percent: number };
      };
    }
  >;
  const d = json[String(appId)]?.data;
  if (!d) return null;
  const year = d.release_date?.date?.match(/\d{4}/)?.[0];
  return {
    name: d.name,
    overview: d.short_description?.trim() || null,
    backdropUrl: d.background_raw ?? d.header_image ?? null,
    genres: (d.genres ?? []).map((g) => g.description),
    year: year ? Number(year) : null,
    score: d.metacritic ? d.metacritic.score / 10 : null,
    isFree: d.is_free ?? false,
    price: d.price_overview
      ? {
          amount: d.price_overview.final / 100,
          currency: d.price_overview.currency,
          discountPercent: d.price_overview.discount_percent,
        }
      : null,
    storeUrl: `https://store.steampowered.com/app/${appId}`,
  };
}
