// BoardGameGeek XML API2: kutu oyunları. 2025 sonbaharından beri kayıtlı uygulama anahtarı gerekiyor
// (https://boardgamegeek.com/applications); `BGG_API_TOKEN` secret'ı yoksa arama sessizce boş döner.
// BGG istek hızına duyarlı (429): istekler arka arkaya değil aralıklı gider; sonuçlar katalogda önbelleklenir.
// Not: BGG veri lisansı ticari olmayan kullanım içindir (XML API Terms of Use).

import type { CatalogItem } from "./tmdb.ts";
import { titleMatchScore } from "./text.ts";

const BASE = "https://boardgamegeek.com/xmlapi2";
const TIMEOUT_MS = 6000;
/** İki BGG isteği arasında en az bu kadar (aynı işlev örneği içinde). */
const GAP_MS = 1200;

export const bggEnabled = () => !!Deno.env.get("BGG_API_TOKEN");

let nextSlot = 0;
async function bgg(path: string): Promise<string> {
  const token = Deno.env.get("BGG_API_TOKEN");
  if (!token) throw new Error("BGG_API_TOKEN tanımlı değil");
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + GAP_MS;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "User-Agent": "momenta-app/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`BGG hatası: ${res.status}`);
  return await res.text();
}

const decode = (s: string) =>
  s
    .replace(/&#10;/g, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&hellip;/g, "…")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** `<tag value="…"/>` değeri. */
const attr = (xml: string, tag: string, extra = "") => {
  const m = xml.match(new RegExp(`<${tag}\\b${extra}[^>]*\\bvalue="([^"]*)"`));
  return m ? decode(m[1]) : null;
};
const num = (v: string | null) => (v != null && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : null);
const text = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? decode(m[1]).trim() : null;
};
const links = (xml: string, type: string) =>
  [...xml.matchAll(new RegExp(`<link type="${type}" id="\\d+" value="([^"]*)"`, "g"))].map((m) => decode(m[1]));

/** Sık görülen BGG kategorilerinin Türkçeleri; bilinmeyenler İngilizce kalır. */
const CATEGORY_TR: Record<string, string> = {
  "Card Game": "Kart oyunu",
  Economic: "Ekonomi",
  Fantasy: "Fantastik",
  "Science Fiction": "Bilim Kurgu",
  Adventure: "Macera",
  Wargame: "Savaş oyunu",
  Party: "Parti oyunu",
  "Party Game": "Parti oyunu",
  Deduction: "Çıkarım",
  Negotiation: "Pazarlık",
  "Abstract Strategy": "Soyut strateji",
  Horror: "Korku",
  Medieval: "Orta Çağ",
  "Ancient": "Antik",
  Exploration: "Keşif",
  Fighting: "Dövüş",
  "Territory Building": "Bölge kurma",
  "City Building": "Şehir kurma",
  Civilization: "Medeniyet",
  "Children's Game": "Çocuk oyunu",
  Puzzle: "Bulmaca",
  Bluffing: "Blöf",
  Humor: "Komedi",
  Mythology: "Mitoloji",
  "Word Game": "Kelime oyunu",
  Trivia: "Bilgi yarışması",
  Animals: "Hayvanlar",
  Dice: "Zar",
  "Murder/Mystery": "Gizem",
  "Space Exploration": "Uzay",
  Political: "Siyaset",
  Racing: "Yarış",
  Trains: "Trenler",
  Nautical: "Denizcilik",
  "Industry / Manufacturing": "Sanayi",
  Farming: "Tarım",
  "Movies / TV / Radio theme": "Film / dizi",
  "Novel-based": "Romandan uyarlama",
  "Comic Book / Strip": "Çizgi roman",
  "Video Game Theme": "Video oyunu",
  Sports: "Spor",
  Educational: "Eğitici",
  Miniatures: "Minyatür",
  Zombies: "Zombi",
  Pirates: "Korsanlar",
  "World War II": "II. Dünya Savaşı",
};

export interface BggThing {
  id: number;
  title: string;
  year: number | null;
  image: string | null;
  overview: string | null;
  genres: string[];
  minPlayers: number | null;
  maxPlayers: number | null;
  minMinutes: number | null;
  maxMinutes: number | null;
  minAge: number | null;
  weight: number | null;
  rank: number | null;
  rating: number | null;
  ratings: number;
  designers: string[];
  artists: string[];
  publishers: string[];
}

/** `<item …>…</item>` bloklarını ayrıştırır (thing yanıtı). */
export function parseThings(xml: string): BggThing[] {
  return [...xml.matchAll(/<item type="boardgame(?:expansion)?" id="(\d+)">([\s\S]*?)<\/item>/g)].map(([, id, x]) => {
    const rankStr = x.match(/<rank type="subtype"[^>]*name="boardgame"[^>]*value="([^"]*)"/)?.[1] ?? null;
    return {
      id: Number(id),
      title: attr(x, "name", ' type="primary"') ?? "",
      year: num(attr(x, "yearpublished")) || null,
      image: text(x, "image"),
      overview: text(x, "description"),
      genres: links(x, "boardgamecategory")
        .map((c) => CATEGORY_TR[c] ?? c)
        .slice(0, 4),
      minPlayers: num(attr(x, "minplayers")) || null,
      maxPlayers: num(attr(x, "maxplayers")) || null,
      minMinutes: num(attr(x, "minplaytime")) || num(attr(x, "playingtime")) || null,
      maxMinutes: num(attr(x, "maxplaytime")) || num(attr(x, "playingtime")) || null,
      minAge: num(attr(x, "minage")) || null,
      weight: num(attr(x, "averageweight")) || null,
      rank: num(rankStr),
      rating: num(attr(x, "average")) || null,
      ratings: num(attr(x, "usersrated")) ?? 0,
      designers: links(x, "boardgamedesigner").filter((d) => d !== "(Uncredited)"),
      artists: links(x, "boardgameartist").filter((d) => d !== "(Uncredited)"),
      publishers: links(x, "boardgamepublisher"),
    };
  });
}

export function boardgameItem(t: BggThing): CatalogItem {
  return {
    external_id: `boardgame:${t.id}`,
    type: "boardgame",
    title: t.title,
    original_title: null,
    year: t.year,
    poster_url: t.image,
    genres: t.genres,
    metadata: {
      bgg_id: t.id,
      vote_average: t.rating ? Math.round(t.rating * 10) / 10 : null,
      // BGG oy sayıları TMDB'den küçük; sıralamada logaritmik kullanılır.
      vote_count: t.ratings,
      min_players: t.minPlayers,
      max_players: t.maxPlayers,
      min_minutes: t.minMinutes,
      max_minutes: t.maxMinutes,
      min_age: t.minAge,
      weight: t.weight ? Math.round(t.weight * 100) / 100 : null,
      bgg_rank: t.rank,
      designers: t.designers.slice(0, 4),
      artists: t.artists.slice(0, 3),
      publisher: t.publishers[0] ?? null,
      overview: t.overview ? t.overview.slice(0, 3000) : null,
    },
  };
}

export async function getBggThings(ids: number[]): Promise<BggThing[]> {
  if (ids.length === 0) return [];
  return parseThings(await bgg(`/thing?type=boardgame&stats=1&id=${ids.join(",")}`));
}

export interface BoardgameSearchItem {
  item: CatalogItem;
  score: number;
}

/** Kutu oyunu araması: BGG adı eşleşenler, sonra oylanma sayısıyla. Anahtar yoksa boş. */
export async function searchBoardgames(query: string): Promise<BoardgameSearchItem[]> {
  if (!bggEnabled()) return [];
  const xml = await bgg(`/search?type=boardgame&query=${encodeURIComponent(query)}`);
  const hits = [...xml.matchAll(/<item type="boardgame" id="(\d+)">([\s\S]*?)<\/item>/g)].map(([, id, x]) => ({
    id: Number(id),
    name: attr(x, "name") ?? "",
  }));
  // BGG aramayı ada göre sıralamaz: önce adı en çok tutanlar (aynı ad birçok baskıda olabilir).
  const top = hits
    .map((h) => ({ ...h, match: titleMatchScore([h.name], query) }))
    .filter((h) => h.match > 0)
    .sort((a, b) => b.match - a.match)
    .slice(0, 12);
  const things = await getBggThings(top.map((h) => h.id));
  const matchOf = new Map(top.map((h) => [h.id, h.match]));
  return things
    .map((t) => ({
      item: boardgameItem(t),
      score: (matchOf.get(t.id) ?? 0) + 0.5 * Math.log10(t.ratings + 1) - 0.5,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

/** Satın alma: Türkiye'de kutu oyunu satan mağazalarda arama; BGG sayfası bölgeden bağımsız. */
export function boardgameLinks(title: string, bggId: number) {
  const q = encodeURIComponent(title);
  return {
    stores: [
      { provider: "Amazon", url: `https://www.amazon.com.tr/s?k=${q}&i=toys` },
      { provider: "Trendyol", url: `https://www.trendyol.com/sr?q=${q}%20kutu%20oyunu` },
      { provider: "Hepsiburada", url: `https://www.hepsiburada.com/ara?q=${q}%20kutu%20oyunu` },
    ],
    bgg: { provider: "BoardGameGeek", url: `https://boardgamegeek.com/boardgame/${bggId}` },
  };
}
