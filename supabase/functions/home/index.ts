// Ana sayfa vitrini: tür başına yeni ve popüler içerikler + makale köşesi.
// Dış API'ler her açılışta çağrılmasın diye sonuçlar home_cache'te 6 saat tutulur.

import { topPodcastsTR } from "../_shared/itunes.ts";
import { deezerTopTurkey } from "../_shared/deezer.ts";
import { anilistCurrentSeason } from "../_shared/anilist.ts";
import { adminClient, cors, json, getUserId, rateLimited } from "../_shared/http.ts";
import { igdbRecentReleases } from "../_shared/igdb.ts";
import { feedCorner } from "../_shared/feeds.ts";
import { openLibraryTrending } from "../_shared/openlibrary.ts";
import { tmdbNowPlaying, tmdbTrendingTv, type CatalogItem } from "../_shared/tmdb.ts";
import { withLang, L } from "../_shared/i18n.ts";

const TTL_MS = 6 * 60 * 60 * 1000;

interface ShelfDef {
  key: string;
  title: string;
  source: string; // upsert_media_batch kaynağı
  load: () => Promise<CatalogItem[]>;
}

const SHELVES: ShelfDef[] = [
  { key: "movies", title: "Vizyondaki filmler", source: "tmdb", load: tmdbNowPlaying },
  { key: "tv", title: "Bu hafta popüler diziler", source: "tmdb", load: tmdbTrendingTv },
  { key: "anime", title: "Bu sezonun animeleri", source: "anilist", load: anilistCurrentSeason },
  { key: "games", title: "Yeni çıkan oyunlar", source: "igdb", load: igdbRecentReleases },
  { key: "music", title: "Türkiye'de bu hafta en çok dinlenenler", source: "deezer", load: deezerTopTurkey },
  { key: "podcasts", title: "Türkiye'de popüler podcastler", source: "itunes", load: topPodcastsTR },
  { key: "books", title: "Gündemdeki kitaplar", source: "openlibrary", load: openLibraryTrending },
  // Anahtar değişince eski önbellek kullanılmaz. v4: akademik veri tabanı yerine seçilmiş bilim / fikir / sol
  // yayınların güncel yazıları (RSS): Evrim Ağacı, Sarkaç, bianet, Quanta, Aeon, Nautilus, The Conversation…
  { key: "articles_v5", title: "Okuma köşesi", source: "feeds", load: () => feedCorner() },
];

const SHELF_TITLES_EN: Record<string, string> = {
  movies: "Now in theaters",
  tv: "Popular series this week",
  anime: "This season's anime",
  games: "New game releases",
  music: "Most listened to in Türkiye this week",
  podcasts: "Popular podcasts in Türkiye",
  books: "Trending books",
  articles_v5: "Reading corner",
};

type Shelf = { key: string; title: string; items: unknown[] };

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
    SHELVES.map(async (def): Promise<Shelf | null> => {
      const hit = byKey.get(def.key);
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
              title: i.title,
              originalTitle: i.original_title,
              year: i.year,
              posterUrl: i.poster_url,
              genres: i.genres,
              voteAverage: i.metadata.vote_average ?? null,
              voteCount: i.metadata.vote_count ?? 0,
            })),
        };
        await db.from("home_cache").upsert({ key: def.key, payload: shelf, updated_at: new Date().toISOString() });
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
      .map((s) => ({ ...s, title: L(s.title, SHELF_TITLES_EN[s.key] ?? s.title) })),
  });
}));
