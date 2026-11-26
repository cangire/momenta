// İçerik detayı + "nerede izlenir". TMDB'den gelen veri 24 saat önbellekte tutulur.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { getTmdbDetail } from "../_shared/tmdb.ts";

const COUNTRY = "TR";
const CACHE_MS = 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  let id = "";
  try {
    ({ id = "" } = await req.json());
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }
  if (!UUID_RE.test(id)) return json({ error: "Geçersiz içerik kimliği" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    const { data: media, error } = await db
      .from("media_items")
      .select("id, type, title, original_title, year, poster_url, genres, metadata")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!media) return json({ error: "İçerik bulunamadı" }, 404);

    let meta = (media.metadata ?? {}) as Record<string, unknown>;
    let genres = media.genres as string[];
    const fetchedAt = typeof meta.detail_fetched_at === "string" ? Date.parse(meta.detail_fetched_at) : 0;

    // Önbellek eskiyse TMDB'den tazele.
    if (Date.now() - fetchedAt > CACHE_MS && meta.tmdb_id && meta.tmdb_type) {
      const d = await getTmdbDetail(meta.tmdb_type as "movie" | "tv", Number(meta.tmdb_id), COUNTRY);
      meta = {
        ...meta,
        overview: d.overview,
        tagline: d.tagline,
        backdrop_url: d.backdrop_url,
        runtime_minutes: d.runtime_minutes,
        seasons: d.seasons,
        episodes: d.episodes,
        vote_average: d.vote_average,
        cast: d.cast,
        detail_fetched_at: new Date().toISOString(),
      };
      if (d.genres.length) genres = d.genres;

      const { error: upErr } = await db
        .from("media_items")
        .update({ metadata: meta, genres, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (upErr) throw upErr;

      // Bu ülkenin listesini baştan yaz.
      const { error: delErr } = await db.from("availability").delete().eq("media_id", id).eq("country", COUNTRY);
      if (delErr) throw delErr;
      if (d.providers.length) {
        const { error: insErr } = await db.from("availability").insert(
          d.providers.map((p) => ({
            media_id: id,
            country: COUNTRY,
            provider: p.provider,
            kind: p.kind,
            provider_logo_url: p.logo_url,
            display_priority: p.display_priority,
            url: d.watch_link,
          })),
        );
        if (insErr) throw insErr;
      }
    }

    const { data: avail, error: avErr } = await db
      .from("availability")
      .select("provider, kind, provider_logo_url, url, price, currency")
      .eq("media_id", id)
      .eq("country", COUNTRY)
      .order("display_priority");
    if (avErr) throw avErr;

    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const str = (v: unknown) => (typeof v === "string" ? v : null);

    return json({
      id: media.id,
      type: media.type,
      title: media.title,
      originalTitle: media.original_title,
      year: media.year,
      posterUrl: media.poster_url,
      genres,
      overview: str(meta.overview),
      tagline: str(meta.tagline),
      backdropUrl: str(meta.backdrop_url),
      runtimeMinutes: num(meta.runtime_minutes),
      seasons: num(meta.seasons),
      episodes: num(meta.episodes),
      voteAverage: num(meta.vote_average),
      cast: Array.isArray(meta.cast) ? meta.cast : [],
      availability: (avail ?? []).map((a) => ({
        provider: a.provider,
        kind: a.kind,
        logoUrl: a.provider_logo_url,
        url: a.url,
        price: a.price,
        currency: a.currency,
      })),
      sources: meta.tmdb_id ? ["tmdb", "justwatch"] : [],
    });
  } catch (e) {
    console.error(e);
    return json({ error: "Detay şu an alınamıyor" }, 500);
  }
});
