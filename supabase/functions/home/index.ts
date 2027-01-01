// Ana sayfa vitrini: tür başına yeni ve popüler içerikler + makale köşesi.
// Dış API'ler her açılışta çağrılmasın diye sonuçlar home_cache'te 6 saat tutulur.

import { topPodcasts } from "../_shared/itunes.ts";
import { topChart } from "../_shared/applemusic.ts";
import { anilistCurrentSeason, anilistTrendingReads } from "../_shared/anilist.ts";
import { adminClient, cors, json, getUserId, rateLimited } from "../_shared/http.ts";
import { igdbRecentReleases } from "../_shared/igdb.ts";
import { feedCorner } from "../_shared/feeds.ts";
import { openAlexCorner } from "../_shared/openalex.ts";
import { openLibraryTrending } from "../_shared/openlibrary.ts";
import { tmdbNowPlaying, tmdbTrendingTv, type CatalogItem } from "../_shared/tmdb.ts";
import { lang, region, withLang, L, titleNames, withTitles } from "../_shared/i18n.ts";

const TTL_MS = 6 * 60 * 60 * 1000;

interface ShelfDef {
  key: string;
  title: string;
  source: string; // upsert_media_batch kaynağı
  load: () => Promise<CatalogItem[]>;
  /** Rafın içeriği dile ("lang") ya da bölgeye ("region") göre değişiyorsa ayrı önbellek. */
  variant?: "lang" | "region";
  /** Raf yalnızca bu dildeki kullanıcıya. */
  onlyLang?: "tr" | "en";
}

/** Bölgenin adı (istek dilinde), ör. "Türkiye", "Almanya" / "Germany". */
function regionName(r: string): string {
  try {
    return new Intl.DisplayNames([lang()], { type: "region" }).of(r) ?? r;
  } catch {
    return r;
  }
}

const SHELVES: ShelfDef[] = [
  { key: "movies", title: "Vizyondaki filmler", source: "tmdb", load: tmdbNowPlaying, variant: "lang" },
  { key: "tv", title: "Bu hafta popüler diziler", source: "tmdb", load: tmdbTrendingTv, variant: "lang" },
  { key: "anime", title: "Bu sezonun animeleri", source: "anilist", load: anilistCurrentSeason },
  { key: "manga", title: "Gündemdeki mangalar", source: "anilist", load: () => anilistTrendingReads("manga") },
  { key: "novels", title: "Gündemdeki noveller", source: "anilist", load: () => anilistTrendingReads("novel") },
  { key: "games", title: "Yeni çıkan oyunlar", source: "igdb", load: igdbRecentReleases },
  // Apple Music ülke listesi (Deezer yerine). v2: sanatçı başına en fazla 2 şarkı (anahtar değişti, eski önbellek
  // kullanılmaz).
  { key: "music_am_v2", title: "", source: "applemusic", load: () => topChart(region()).then((r) => r.items), variant: "region" },
  { key: "podcasts", title: "", source: "itunes", load: () => topPodcasts(region()), variant: "region" },
  { key: "books", title: "Gündemdeki kitaplar", source: "openlibrary", load: openLibraryTrending },
  // Anahtar değişince eski önbellek kullanılmaz. v10: her konuda en az 3 yayın. v9: Fikir Turu, Daktilo1984. v8: Sarkaç görselsiz. v7: Perspektif (Türkçe Fikir / Siyaset). v6: Türkçe kullanıcıya önce Türkçe yayınlar. v4: akademik veri tabanı yerine seçilmiş bilim / fikir / sol
  // yayınların güncel yazıları (RSS): Evrim Ağacı, Sarkaç, bianet, Quanta, Aeon, Nautilus, The Conversation…
  {
    key: "articles_v10",
    title: "Okuma köşesi",
    source: "feeds",
    // İngilizce kullanıcıya yalnızca İngilizce yayınlar.
    load: () => (lang() === "en" ? feedCorner(4, "en") : feedCorner()),
    variant: "lang",
  },
  // Türkçe akademik makaleler (OpenAlex; çoğu DergiPark dergileri). Anahtar "articles" ile başlar: uygulama rafı konu
  // düğmeleriyle çizer. v2: emek, eleştirel kuram, feminizm, ekoloji temaları başta. v3: Din Bilimleri yok.
  {
    key: "articles_academic_v3",
    title: "Üniversitelerden yeni makaleler",
    source: "openalex",
    load: openAlexCorner,
    onlyLang: "tr",
  },
];

const SHELF_TITLES_EN: Record<string, string> = {
  movies: "Now in theaters",
  tv: "Popular series this week",
  anime: "This season's anime",
  manga: "Trending manga",
  novels: "Trending light novels",
  games: "New game releases",
  books: "Trending books",
  articles_v10: "Reading corner",
};

type Shelf = { key: string; title: string; items: unknown[] };
type CachedItem = { type: string; title: string; originalTitle?: string | null; names?: unknown };

/** Önbellek anahtarı: Türkçe / Türkiye için eski anahtar (önbellek korunur), diğerleri için ek. */
function cacheKey(def: ShelfDef): string {
  if (def.variant === "lang") return lang() === "tr" ? def.key : `${def.key}:${lang()}`;
  if (def.variant === "region") {
    return region() === "TR" ? def.key : `${def.key}:${region()}`;
  }
  return def.key;
}

/** Bölgeye bağlı rafların başlığı. */
function shelfTitle(def: ShelfDef): string {
  if (def.key === "music_am_v2") {
    const n = regionName(region());
    return L(`Bu hafta en çok dinlenenler · ${n}`, `Most listened to in ${n} this week`);
  }
  if (def.key === "podcasts") {
    const n = regionName(region());
    return L(`Popüler podcastler · ${n}`, `Popular podcasts in ${n}`);
  }
  return L(def.title, SHELF_TITLES_EN[def.key] ?? def.title);
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Dış API kotalarını korumak için yalnızca oturum açmış kullanıcılar (uygulama her zaman oturumla çağırır).
  const limitDb = adminClient();
  const limitUser = await getUserId(req, limitDb);
  if (!limitUser) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(limitDb, limitUser, "home", 30, 60);
  if (limited) return limited;
  const db = adminClient();

  const { data: cached } = await db.from("home_cache").select("key, payload, updated_at");
  const byKey = new Map((cached ?? []).map((c) => [c.key, c]));

  const shelves = await Promise.all(
    SHELVES.filter((d) => !d.onlyLang || d.onlyLang === lang()).map(async (def): Promise<Shelf | null> => {
      const key = cacheKey(def);
      const hit = byKey.get(key);
      if (hit && Date.now() - Date.parse(hit.updated_at) < TTL_MS) return hit.payload as Shelf;

      try {
        const items = await def.load();
        if (items.length === 0) throw new Error("boş liste");
        const { data, error } = await db.rpc("upsert_media_batch", { p_source: def.source, p_items: items });
        if (error) throw error;
        const ids = new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
        const shelf: Shelf = {
          key: def.key,
          title: def.title,
          items: items
            .filter((i) => ids.has(i.external_id))
            .map((i) => ({
              id: ids.get(i.external_id),
              type: i.type,
              // Önbellek herkes için ortak: ad Otomatik haliyle, seçim yanıtta (withTitles).
              title: i.title,
              originalTitle: i.original_title,
              names: titleNames(i.metadata),
              year: i.year,
              posterUrl: i.poster_url,
              genres: i.genres,
              voteAverage: i.metadata.vote_average ?? null,
              voteCount: i.metadata.vote_count ?? 0,
              ...(i.type === "manga" || i.type === "novel" ? { readFormat: i.metadata.read_format ?? null } : {}),
            })),
        };
        await db.from("home_cache").upsert({ key, payload: shelf, updated_at: new Date().toISOString() });
        return shelf;
      } catch (e) {
        console.warn(`Vitrin '${def.key}' yenilenemedi:`, e);
        // Kaynak düşerse eski listeyi göster (varsa).
        return (hit?.payload as Shelf) ?? null;
      }
    }),
  );

  return json({
    shelves: shelves
      .filter((s): s is Shelf => !!s && s.items.length > 0)
      .map((s) => {
        const def = SHELVES.find((d) => d.key === s.key);
        return { ...s, title: def ? shelfTitle(def) : s.title, items: (s.items as CachedItem[]).map(withTitles) };
      }),
  });
}));
