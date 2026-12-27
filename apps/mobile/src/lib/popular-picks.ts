import type { MediaType, SearchResult } from "@momenta/shared";

import { discover } from "@/lib/discover";
import { getLocale } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";

export interface PickShelf {
  key: string;
  items: SearchResult[];
}

/** Raf başına en fazla eser ("Daha fazla" açılınca). */
const PER_SHELF = 18;
/** Yerli yapımlar dış kaynaktan gelir; gecikirse ekran onu beklemez. */
const LOCAL_TIMEOUT_MS = 2500;

/** Oy sayısı tutulan türler, ekrandaki sırayla. Müzik ve podcastte oy yok: onlar ana sayfa raflarından gelir. */
const VOTED: { key: string; type: MediaType }[] = [
  { key: "movies", type: "movie" },
  { key: "tv", type: "tv" },
  { key: "games", type: "game" },
  { key: "anime", type: "anime" },
  { key: "books", type: "book" },
  { key: "manga", type: "manga" },
  { key: "novels", type: "novel" },
];
const FROM_HOME = ["music", "podcasts"];

/**
 * Serinin ortak adı: "Avengers: Endgame" ve "The Avengers" → "avengers", "Portal 2" → "portal",
 * "Harry Potter ve Sırlar Odası" → "harry potter". Yalnızca aynı seriyi bir kez göstermek için; kayda yazılmaz.
 */
export function franchiseKey(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/^the\s+/, "")
    .split(/[:(—–]|\s-\s|\s(?:season|part|vol\.?|and the|ve|and)\s/)[0]
    .trim();
  const short = base.replace(/\s+(?:\d+|[ivx]+)(?:\s.*)?$/, "").trim();
  return short || base || title.toLowerCase();
}

/** Aynı serinin yalnızca en bilineni kalır (liste bilinirliğe göre sıralı gelir). */
export function onePerFranchise<T extends { title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const key = franchiseKey(i.title);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface Row {
  id: string;
  type: MediaType;
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
  genres: string[] | null;
}

async function mostVoted(type: MediaType): Promise<SearchResult[]> {
  const { data, error } = await supabase
    .from("media_items")
    .select("id, type, title:title_l, original_title, year, poster_url:poster_l, genres")
    .eq("type", type)
    .not("poster_url", "is", null)
    .order("metadata->vote_count", { ascending: false, nullsFirst: false })
    .limit(60)
    .returns<Row[]>();
  if (error) throw error;
  return onePerFranchise(data ?? [])
    .slice(0, PER_SHELF)
    .map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      originalTitle: r.original_title,
      year: r.year,
      posterUrl: r.poster_url,
      genres: r.genres ?? [],
    }));
}

/** Türkçe kullanıcıya yerli film ve diziler (dünya çapında oy sayısıyla sıralanınca hiç görünmüyorlar). */
async function localShelf(hidden: Set<string>): Promise<PickShelf | null> {
  if (getLocale() !== "tr") return null;
  const lists = await Promise.all(
    (["movie", "tv"] as const)
      .filter((type) => !hidden.has(type))
      .map((type) =>
        discover({ type, genres: [], years: "all", minRating: 0, sort: "rating", page: 1, country: "TR" })
          .then((r) => onePerFranchise(r.results.filter((i) => i.posterUrl)))
          .catch(() => [] as SearchResult[]),
      ),
  );
  // Film ve dizi sırayla: ilk bakışta ikisi de görünsün.
  const items: SearchResult[] = [];
  for (let i = 0; items.length < PER_SHELF && lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (l[i]) items.push(l[i]);
  }
  return items.length ? { key: "local", items: items.slice(0, PER_SHELF) } : null;
}

async function homeShelves(hidden: Set<string>): Promise<PickShelf[]> {
  if (hidden.has("music") && hidden.has("podcast")) return [];
  const { data } = await supabase.functions.invoke<{ shelves: PickShelf[] }>("home");
  return (data?.shelves ?? [])
    .map((s) => ({ ...s, key: s.key.startsWith("music") ? "music" : s.key }))
    .filter((s) => FROM_HOME.includes(s.key))
    .map((s) => ({
      key: s.key,
      items: s.items.filter((i) => !hidden.has(i.type)).slice(0, PER_SHELF),
    }));
}

/**
 * "Sevdiklerini seç" için herkesin bildiği eserler. Ana sayfa rafları vizyondakileri ve yeni çıkanları gösterir; yeni
 * gelen kişi orada bitirip sevdiği şeyi bulamıyordu. Bir tür alınamazsa diğerleri yine gelir; hiçbiri gelmezse hata.
 */
export async function getPopularPicks(hidden: Set<string>): Promise<PickShelf[]> {
  const safe = <T>(p: Promise<T>, empty: T) =>
    p.catch((e: unknown) => {
      logError(e, "popularPicks.load");
      return empty;
    });
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), LOCAL_TIMEOUT_MS));
  const [voted, local, home] = await Promise.all([
    Promise.all(
      VOTED.filter((v) => !hidden.has(v.type)).map(async (v) => ({
        key: v.key,
        items: await safe(mostVoted(v.type), []),
      })),
    ),
    Promise.race([safe(localShelf(hidden), null), late]),
    safe(homeShelves(hidden), []),
  ]);
  const [first, ...rest] = voted;
  const shelves = [...(first ? [first] : []), ...(local ? [local] : []), ...rest, ...home].filter(
    (s) => s.items.length > 0,
  );
  if (shelves.length === 0) throw new Error("popular picks empty");
  return shelves;
}
