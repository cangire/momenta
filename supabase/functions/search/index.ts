// Birleşik arama: şimdilik TMDB (film, dizi, anime). Oyun ve kitap kaynakları eklenecek.
// Sonuçlar katalog önbelleğine (media_items) yazılır ve media_id ile döner.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { searchTmdb } from "../_shared/tmdb.ts";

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
    const items = await searchTmdb(query);
    if (items.length === 0) return json({ results: [] });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data, error } = await admin.rpc("upsert_media_batch", {
      p_source: "tmdb",
      p_items: items,
    });
    if (error) throw error;

    const idByExternal = new Map(
      (data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]),
    );

    return json({
      results: items.map((item) => ({
        id: idByExternal.get(item.external_id),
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
