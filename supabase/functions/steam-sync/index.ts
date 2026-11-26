// Bağlı Steam hesabındaki oyunları kataloğa ve kullanıcının kütüphanesine aktarır.
// Kurallar: son 2 haftada oynanan → "Oynuyorum", hiç oynanmamış → "Oynayacağım", diğerleri → "Oynadım".
// Kullanıcının elle verdiği durum/puan ezilmez; yalnızca oynama süreleri güncellenir.

import { adminClient, cors, getUserId, json } from "../_shared/http.ts";
import { getOwnedGames, steamGameToCatalogItem, type SteamOwnedGame } from "../_shared/steam.ts";

const CHUNK = 500;

function statusFor(g: SteamOwnedGame): "in_progress" | "planned" | "completed" {
  if ((g.playtime_2weeks ?? 0) > 0) return "in_progress";
  if (g.playtime_forever === 0) return "planned";
  return "completed";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: "Giriş yapmalısın" }, 401);

  const { data: link } = await db
    .from("linked_accounts")
    .select("external_user_id")
    .eq("user_id", userId)
    .eq("platform", "steam")
    .maybeSingle();
  if (!link) return json({ error: "Steam hesabı bağlı değil" }, 400);

  try {
    const games = await getOwnedGames(link.external_user_id);
    if (games === null) return json({ error: "private" }, 409);

    let imported = 0;
    let updated = 0;
    for (let i = 0; i < games.length; i += CHUNK) {
      const chunk = games.slice(i, i + CHUNK);
      const { data: ids, error } = await db.rpc("upsert_media_batch", {
        p_source: "steam",
        p_items: chunk.map(steamGameToCatalogItem),
      });
      if (error) throw error;
      const mediaIdByAppId = new Map(
        (ids as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]),
      );

      const mediaIds = [...mediaIdByAppId.values()];
      const { data: existing, error: exErr } = await db
        .from("user_library")
        .select("media_id")
        .eq("user_id", userId)
        .in("media_id", mediaIds);
      if (exErr) throw exErr;
      const have = new Set((existing ?? []).map((e) => e.media_id));

      const now = new Date().toISOString();
      const fresh = [];
      const updates: { mediaId: string; g: SteamOwnedGame }[] = [];
      for (const g of chunk) {
        const mediaId = mediaIdByAppId.get(`game:${g.appid}`);
        if (!mediaId) continue;
        if (have.has(mediaId)) {
          updates.push({ mediaId, g });
        } else {
          fresh.push({
            user_id: userId,
            media_id: mediaId,
            status: statusFor(g),
            source: "steam",
            playtime_minutes: g.playtime_forever,
            playtime_2weeks_minutes: g.playtime_2weeks ?? 0,
            // Son oynama zamanı varsa kütüphane sıralaması için onu kullan.
            updated_at: g.rtime_last_played ? new Date(g.rtime_last_played * 1000).toISOString() : now,
          });
        }
      }
      // Var olan kayıtlarda yalnızca süreleri güncelle (durum ve puan kullanıcınındır).
      for (let j = 0; j < updates.length; j += 50) {
        await Promise.all(
          updates.slice(j, j + 50).map(({ mediaId, g }) =>
            db
              .from("user_library")
              .update({ playtime_minutes: g.playtime_forever, playtime_2weeks_minutes: g.playtime_2weeks ?? 0 })
              .eq("user_id", userId)
              .eq("media_id", mediaId),
          ),
        );
      }
      updated += updates.length;

      if (fresh.length) {
        const { error: insErr } = await db.from("user_library").insert(fresh);
        if (insErr) throw insErr;
        imported += fresh.length;
      }
    }

    await db
      .from("linked_accounts")
      .update({ last_synced_at: new Date().toISOString(), item_count: games.length })
      .eq("user_id", userId)
      .eq("platform", "steam");

    return json({ total: games.length, imported, updated });
  } catch (e) {
    console.error(e);
    return json({ error: "Steam kütüphanesi aktarılamadı" }, 500);
  }
});
