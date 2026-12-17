// Yakında gelecekler: önümüzdeki aylarda çıkacak en çok beklenen filmler, diziler, animeler, mangalar, novel'lar ve
// oyunlar.
// Ana sayfa vitriniyle aynı düzen: kaynaklar home_cache'te 12 saat tutulur, içerikler media_items'a yazılır
// (kullanıcı tek dokunuşla İzleyeceğim / Oynayacağım'a ekleyebilsin; çıkış günü takvim bildirimi gelir).

import { anilistUpcoming } from "../_shared/anilist.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { igdbUpcoming } from "../_shared/igdb.ts";
import { tmdbUpcomingMovies, tmdbUpcomingTv, type CatalogItem } from "../_shared/tmdb.ts";
import { withLang, L, titleNames, withTitles } from "../_shared/i18n.ts";

const TTL_MS = 12 * 60 * 60 * 1000;

const SHELVES: { key: string; title: string; source: string; load: () => Promise<CatalogItem[]> }[] = [
  { key: "upcoming_movies", title: "Vizyona girecek filmler", source: "tmdb", load: tmdbUpcomingMovies },
  { key: "upcoming_tv", title: "Yeni başlayacak diziler", source: "tmdb", load: tmdbUpcomingTv },
  { key: "upcoming_anime", title: "Yakında başlayacak animeler", source: "anilist", load: () => anilistUpcoming("anime") },
  { key: "upcoming_manga", title: "Yakında başlayacak mangalar", source: "anilist", load: () => anilistUpcoming("manga") },
  { key: "upcoming_novel", title: "Yakında çıkacak novel'lar", source: "anilist", load: () => anilistUpcoming("novel") },
  { key: "upcoming_games", title: "En çok beklenen oyunlar", source: "igdb", load: igdbUpcoming },
];

const SHELF_TITLES_EN: Record<string, string> = {
  upcoming_movies: "Upcoming movies",
  upcoming_tv: "Upcoming series",
  upcoming_anime: "Upcoming anime",
  upcoming_manga: "Upcoming manga",
  upcoming_novel: "Upcoming novels",
  upcoming_games: "Most anticipated games",
};

// Önbellekteki başlık ve "Tahmini: 2026" etiketi Türkçe saklanır; yanıtta istek diline çevrilir.
function localize(s: Shelf): Shelf {
  return {
    ...s,
    title: L(s.title, SHELF_TITLES_EN[s.key] ?? s.title),
    items: (s.items as { type: string; title: string; releaseLabel?: string | null }[]).map((i) => ({
      ...withTitles(i),
      releaseLabel: i.releaseLabel ? L(i.releaseLabel, i.releaseLabel.replace(/^Tahmini: /, "Expected: ")) : i.releaseLabel,
    })),
  };
}

type Shelf = { key: string; title: string; items: unknown[] };

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(db, userId, "upcoming", 30, 60);
  if (limited) return limited;

  const { data: cached } = await db
    .from("home_cache")
    .select("key, payload, updated_at")
    .in(
      "key",
      SHELVES.map((s) => s.key),
    );
  const byKey = new Map((cached ?? []).map((c) => [c.key, c]));

  const shelves = await Promise.all(
    SHELVES.map(async (def): Promise<Shelf | null> => {
      const hit = byKey.get(def.key);
      if (hit && Date.now() - Date.parse(hit.updated_at) < TTL_MS) return hit.payload as Shelf;
      try {
        const items = (await def.load()).filter((i) => i.poster_url);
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
              releaseDate: (i.metadata.release_date as string | undefined) ?? null,
              releaseLabel: (i.metadata.release_label as string | undefined) ?? null,
            }))
            // Tarihi bilinenler yakından uzağa, sonra tarihsizler (popülerlik sırası korunur).
            .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999")),
        };
        await db.from("home_cache").upsert({ key: def.key, payload: shelf, updated_at: new Date().toISOString() });
        return shelf;
      } catch (e) {
        console.warn(`Yakında '${def.key}' yenilenemedi:`, e);
        return (hit?.payload as Shelf) ?? null;
      }
    }),
  );

  return json({ shelves: shelves.filter((s): s is Shelf => !!s && s.items.length > 0).map(localize) });
}));
