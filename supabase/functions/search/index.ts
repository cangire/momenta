// Birleşik arama: TMDB (film, dizi, anime) + AniList (anime) + IGDB (oyun) + Open Library (kitap).
// Aynı anime iki kaynakta da varsa tek kayıt olarak birleştirilir (TMDB kaydına AniList kimliği bağlanır).
// Sonuçlar katalog önbelleğine (media_items) yazılır ve media_id ile döner.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { isSameAnime, searchAnilist, type AnilistSearchItem } from "../_shared/anilist.ts";
import { searchIgdb, type IgdbSearchItem } from "../_shared/igdb.ts";
import { searchOpenLibrary, type BookSearchItem } from "../_shared/openlibrary.ts";
import { searchTmdb, type CatalogItem } from "../_shared/tmdb.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function upsert(db: SupabaseClient, source: string, items: CatalogItem[]): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();
  const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: items });
  if (error) throw error;
  return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
}

/** IGDB oyunlarından Steam kimliği katalogda olanların IGDB kimliğini o kayda bağlar. */
async function linkGamesToSteam(db: SupabaseClient, games: IgdbSearchItem[]) {
  const withSteam = games.filter((g) => g.steamAppId);
  if (withSteam.length === 0) return;
  const { data } = await db
    .from("external_ids")
    .select("media_id, external_id")
    .eq("source", "steam")
    .in(
      "external_id",
      withSteam.map((g) => `game:${g.steamAppId}`),
    );
  const mediaBySteam = new Map((data ?? []).map((r) => [r.external_id, r.media_id]));
  const rows = withSteam
    .filter((g) => mediaBySteam.has(`game:${g.steamAppId}`))
    .map((g) => ({
      media_id: mediaBySteam.get(`game:${g.steamAppId}`)!,
      source: "igdb",
      external_id: g.item.external_id,
    }));
  if (rows.length) {
    await db.from("external_ids").upsert(rows, { onConflict: "source,external_id", ignoreDuplicates: true });
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  let query = "";
  try {
    ({ query = "" } = await req.json());
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }
  query = String(query).trim();
  if (query.length < 2) return json({ results: [] });
  if (query.length > 100) return json({ error: "Arama çok uzun" }, 400);

  try {
    // AniList düşerse (ör. hız limiti) arama yalnızca TMDB ile devam eder.
    // Yardımcı kaynaklardan biri düşerse arama diğerleriyle devam eder.
    const [tmdb, anilist, games, books] = await Promise.all([
      searchTmdb(query),
      searchAnilist(query).catch((e) => {
        console.warn("AniList araması başarısız:", e);
        return [] as AnilistSearchItem[];
      }),
      searchIgdb(query).catch((e) => {
        console.warn("IGDB araması başarısız:", e);
        return [] as IgdbSearchItem[];
      }),
      searchOpenLibrary(query).catch((e) => {
        console.warn("Open Library araması başarısız:", e);
        return [] as BookSearchItem[];
      }),
    ]);

    // AniList sonucunu TMDB'deki aynı animeyle eşleştir; eşleşmeyenler ayrı kayıt olur.
    const links: { tmdbExternalId: string; anilistId: number }[] = [];
    const anilistOnly: AnilistSearchItem[] = [];
    for (const a of anilist) {
      const match = tmdb.find((t) => t.item.type === "anime" && isSameAnime(t, a));
      if (match) {
        links.push({ tmdbExternalId: match.item.external_id, anilistId: a.anilistId });
        // Animede AniList'in İngilizce/romaji adı ("Hunter x Hunter") Türkçe çeviriden daha tanıdık.
        match.item.title = a.item.title;
        match.item.original_title = a.item.original_title;
        match.score = Math.max(match.score, a.score);
      } else {
        anilistOnly.push(a);
      }
    }

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Steam'den içe aktarılmış oyunlar zaten katalogda olabilir: IGDB kaydını onlara bağla,
    // böylece aynı oyun iki kez görünmez.
    await linkGamesToSteam(db, games);

    const [tmdbIds, anilistIds, gameIds, bookIds] = await Promise.all([
      upsert(db, "tmdb", tmdb.map((t) => t.item)),
      upsert(db, "anilist", anilistOnly.map((a) => a.item)),
      upsert(db, "igdb", games.map((g) => g.item)),
      upsert(db, "openlibrary", books.map((b) => b.item)),
    ]);

    // Yeni oyunların Steam kimliğini de kaydet — sonradan Steam'den içe aktarılınca aynı kayda düşsün.
    const steamRows = games
      .filter((g) => g.steamAppId && gameIds.get(g.item.external_id))
      .map((g) => ({ media_id: gameIds.get(g.item.external_id)!, source: "steam", external_id: `game:${g.steamAppId}` }));
    if (steamRows.length) {
      await db.from("external_ids").upsert(steamRows, { onConflict: "source,external_id", ignoreDuplicates: true });
    }

    // Eşleşen animelerin AniList kimliğini TMDB kaydına bağla (zaten bağlıysa dokunma).
    const linkRows = links
      .map((l) => ({
        media_id: tmdbIds.get(l.tmdbExternalId),
        source: "anilist",
        external_id: `anime:${l.anilistId}`,
      }))
      .filter((r) => r.media_id);
    if (linkRows.length) {
      const { error } = await db
        .from("external_ids")
        .upsert(linkRows, { onConflict: "source,external_id", ignoreDuplicates: true });
      if (error) console.warn("AniList bağlantısı yazılamadı:", error.message);
    }

    const combined = [
      ...tmdb.map((t) => ({ item: t.item, score: t.score, id: tmdbIds.get(t.item.external_id) })),
      ...anilistOnly.map((a) => ({ item: a.item, score: a.score, id: anilistIds.get(a.item.external_id) })),
      ...games.map((g) => ({ item: g.item, score: g.score, id: gameIds.get(g.item.external_id) })),
      ...books.map((b) => ({ item: b.item, score: b.score, id: bookIds.get(b.item.external_id) })),
    ]
      .filter((x) => x.id)
      .sort((a, b) => b.score - a.score);

    return json({
      results: combined.map(({ item, id }) => ({
        id,
        type: item.type,
        title: item.title,
        originalTitle: item.original_title,
        year: item.year,
        posterUrl: item.poster_url,
        genres: item.genres,
        voteAverage: item.metadata.vote_average ?? null,
        voteCount: item.metadata.vote_count ?? 0,
      })),
    });
  } catch (e) {
    console.error(e);
    return json({ error: "Arama şu an yapılamıyor" }, 500);
  }
});
