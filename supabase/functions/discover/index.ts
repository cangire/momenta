// Yazmadan keşif: bir tür seç, alt tür (fantastik, bilim kurgu…), yıl aralığı ve en düşük puanla süz.
// Film / dizi TMDB'den, anime / manga / novel AniList'ten, oyun IGDB'den; diğer türler kendi kataloğumuzdan
// (daha önce aranmış / eklenmiş içerikler). Sonuçlar katalog önbelleğine yazılır ve media_id ile döner.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { anilistCountryOptions, anilistDiscover, anilistDiscoverGenres } from "../_shared/anilist.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { L, withLang, displayTitles } from "../_shared/i18n.ts";
import { igdbDiscover, igdbDiscoverGenres } from "../_shared/igdb.ts";
import {
  type CatalogItem,
  type DiscoverParams,
  tmdbCountryOptions,
  tmdbDiscover,
  tmdbDiscoverGenres,
  tmdbWatchProviders,
} from "../_shared/tmdb.ts";
import { fillMomentaRatings, momentaRatings } from "../_shared/momenta-rating.ts";
import { steamPositiveOf } from "../_shared/steam.ts";
import { isoToMarc, languageOptions, parseLanguage } from "../_shared/discover-language.ts";

const TYPES = [
  "movie", "tv", "anime", "manga", "novel", "game", "book", "comic", "audiobook", "music", "podcast", "article", "youtube",
] as const;
type DiscoverType = (typeof TYPES)[number];

const SOURCE: Partial<Record<DiscoverType, string>> = {
  movie: "tmdb",
  tv: "tmdb",
  anime: "anilist",
  manga: "anilist",
  novel: "anilist",
  game: "igdb",
};

// Tür değil, biçim bildiren etiketler (katalogdaki türlerden seçenek çıkarırken).
const NOT_GENRES = new Set(["Albüm", "Şarkı", "Single", "EP", "Makale", "Kitap", "Podcast", "TV Filmi"]);

async function upsert(db: SupabaseClient, source: string, items: CatalogItem[]): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();
  const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: items });
  if (error) throw error;
  return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
}

/** Katalogdaki türler: en sık geçen 24 alt tür. */
async function catalogGenres(db: SupabaseClient, type: DiscoverType): Promise<string[]> {
  const { data } = await db.from("media_items").select("genres").eq("type", type).limit(2000);
  const count = new Map<string, number>();
  for (const r of data ?? []) for (const g of (r.genres as string[]) ?? []) if (!NOT_GENRES.has(g)) count.set(g, (count.get(g) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([g]) => g);
}

/** Dil bilgisi tutulan türler: makale (yazı dili, OpenAlex), kitap (baskı dilleri, Open Library). */
const LANGUAGE_TYPES = new Set<DiscoverType>(["article", "book"]);

/** Seçili alt türde sonucu olan diller (en az 3 içerik). */
async function catalogLanguages(db: SupabaseClient, type: DiscoverType, genres: string[]): Promise<string[]> {
  let q = db
    .from("media_items")
    .select(type === "book" ? "languages:metadata->languages" : "language:metadata->>language")
    .eq("type", type);
  if (genres.length) q = q.overlaps("genres", genres);
  const { data } = await q.limit(5000);
  return languageOptions((data ?? []) as { language?: string | null; languages?: unknown }[]);
}

/** Kendi kataloğumuzdan keşif (dış kaynağın keşif ucu olmayan türler). */
async function catalogDiscover(db: SupabaseClient, type: DiscoverType, p: DiscoverParams & { language?: string | null }) {
  let q = db
    .from("media_items")
    .select("id, type, title, original_title, year, poster_url, genres, metadata")
    .eq("type", type);
  if (p.genres.length) q = q.overlaps("genres", p.genres);
  if (p.language) {
    // Kitap: o dilde baskısı olanlar; makale: o dilde yazılanlar.
    const marc = type === "book" ? isoToMarc(p.language) : null;
    if (type === "book") q = marc ? q.filter("metadata->languages", "cs", JSON.stringify([marc])) : q.eq("id", "00000000-0000-0000-0000-000000000000");
    else q = q.eq("metadata->>language", p.language);
  }
  if (p.yearFrom) q = q.gte("year", p.yearFrom);
  if (p.yearTo) q = q.lte("year", p.yearTo);
  if (p.minRating) q = q.gte("metadata->vote_average", p.minRating);
  q =
    p.sort === "newest"
      ? q.order("year", { ascending: false, nullsFirst: false })
      : p.sort === "rating"
        ? q.order("metadata->vote_average", { ascending: false, nullsFirst: false })
        : q.order("metadata->vote_count", { ascending: false, nullsFirst: false });
  const from = (Math.min(Math.max(p.page, 1), 20) - 1) * 20;
  const { data, error } = await q.range(from, from + 19);
  if (error) throw error;
  return (data ?? []).map((m) => ({ id: m.id as string, item: { ...m, external_id: "" } as unknown as CatalogItem }));
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(db, userId, "discover", 60, 60);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  const type = String(body.type ?? "") as DiscoverType;
  if (!TYPES.includes(type)) return json({ error: L("Geçersiz tür", "Invalid type") }, 400);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  const p: DiscoverParams = {
    genres: (Array.isArray(body.genres) ? body.genres : []).map(String).slice(0, 6),
    yearFrom: num(body.yearFrom),
    yearTo: num(body.yearTo),
    minRating: Math.min(Math.max(num(body.minRating) ?? 0, 0), 9),
    sort: body.sort === "rating" || body.sort === "newest" ? body.sort : "popular",
    page: num(body.page) ?? 1,
    country: typeof body.country === "string" && /^[A-Z]{2}$/.test(body.country) ? body.country : null,
    providers: (Array.isArray(body.providers) ? body.providers : [])
      .map((x) => num(x))
      .filter((x): x is number => x !== null && x > 0)
      .slice(0, 8),
  };

  try {
    const genreOptions =
      type === "movie" || type === "tv"
        ? tmdbDiscoverGenres(type)
        : type === "anime" || type === "manga" || type === "novel"
          ? anilistDiscoverGenres()
          : type === "game"
            ? igdbDiscoverGenres()
            : await catalogGenres(db, type);

    // Film / dizi: Türkiye'deki platformlar (süzgeç seçenekleri); alınamazsa süzgeç gizlenir, keşif sürer.
    const providerOptions =
      type === "movie" || type === "tv" ? await tmdbWatchProviders(type).catch(() => []) : [];

    // Seçili tür / alt türde sonucu olan ülkeler (yalnızca ilk sayfada); alınamazsa null → istemci hepsini gösterir.
    const countryPromise =
      p.page > 1
        ? undefined
        : type === "movie" || type === "tv"
          ? tmdbCountryOptions(type, p).catch(() => null)
          : type === "anime" || type === "manga" || type === "novel"
            ? anilistCountryOptions(type, p).catch(() => null)
            : null;

    let rows: { id: string; item: CatalogItem }[];
    const source = SOURCE[type];
    if (source) {
      const items =
        type === "movie" || type === "tv"
          ? await tmdbDiscover(type, p)
          : type === "game"
            ? await igdbDiscover(p)
            : await anilistDiscover(type as "anime" | "manga" | "novel", p);
      const ids = await upsert(db, source, items);
      rows = items.filter((i) => ids.get(i.external_id)).map((i) => ({ id: ids.get(i.external_id)!, item: i }));
    } else {
      rows = await catalogDiscover(db, type, {
        ...p,
        language: LANGUAGE_TYPES.has(type) ? parseLanguage(body.language) : null,
      });
    }

    const countryOptions = await countryPromise;
    // Makalede dil seçenekleri (yalnızca ilk sayfada).
    const languages =
      LANGUAGE_TYPES.has(type) && p.page <= 1 ? await catalogLanguages(db, type, p.genres).catch(() => null) : undefined;
    return json({
      genreOptions,
      providerOptions,
      ...(countryOptions !== undefined ? { countryOptions } : {}),
      ...(languages !== undefined ? { languageOptions: languages } : {}),
      hasMore: rows.length >= 20 && p.page < 20,
      results: fillMomentaRatings(rows.map(({ id, item }) => {
        const meta = (item.metadata ?? {}) as Record<string, unknown>;
        return {
          id,
          type: item.type,
          ...displayTitles(item),
          year: item.year,
          posterUrl: item.poster_url,
          genres: item.genres,
          voteAverage: (meta.vote_average as number | null | undefined) ?? null,
          voteCount: (meta.vote_count as number | undefined) ?? 0,
          ...(Array.isArray(meta.authors) ? { authors: (meta.authors as string[]).slice(0, 6) } : {}),
          ...(item.type === "article" ? { citations: (meta.citations as number | undefined) ?? null } : {}),
          ...(item.type === "game" ? { steamPositive: steamPositiveOf(meta) } : {}),
          ...(item.type === "youtube" ? { ytKind: meta.yt_kind ?? null } : {}),
          ...(item.type === "manga" || item.type === "novel" ? { readFormat: meta.read_format ?? null } : {}),
        };
      }), await momentaRatings(db, rows.map((r) => r.id))),
    });
  } catch (e) {
    console.error(e);
    return json({ error: L("Keşif şu an yapılamıyor", "Discover is unavailable right now") }, 500);
  }
}));
