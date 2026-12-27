// Bağlı Steam hesabındaki oyunları kataloğa ve kullanıcının kütüphanesine aktarır.
// Kurallar: son 60 günde oynanan → "Oynuyorum", hiç oynanmamış → "Oynayacağım", diğerleri → "Oynadım".
// Kullanıcının elle değiştirdiği kayıtlar (source = 'manual') ezilmez; yalnızca oynama süreleri güncellenir.
// Hâlâ Steam'in belirlediği durumda olan kayıtlar (source = 'steam') her senkronda yeniden değerlendirilir.
// Steam istek listesi de "İstek listesi"ne (sahip değil + planned, source = 'steam_wishlist') aktarılır.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { allRows } from "../_shared/all-rows.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import {
  getOwnedGames,
  getStoreItems,
  getWishlist,
  steamGameToCatalogItem,
  type SteamOwnedGame,
} from "../_shared/steam.ts";
import { withLang, L } from "../_shared/i18n.ts";

const CHUNK = 500;

const ACTIVE_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

function statusFor(g: SteamOwnedGame): "in_progress" | "planned" | "completed" {
  if ((g.playtime_2weeks ?? 0) > 0) return "in_progress";
  if (g.rtime_last_played && Date.now() - g.rtime_last_played * 1000 < ACTIVE_WINDOW_MS) return "in_progress";
  if (g.playtime_forever === 0) return "planned";
  return "completed";
}

function lastPlayed(g: SteamOwnedGame, fallback: string): string {
  return g.rtime_last_played ? new Date(g.rtime_last_played * 1000).toISOString() : fallback;
}

/**
 * Steam istek listesini aktarır. Sahip olunan oyunlar atlanır; kullanıcının elle eklediği kayıtlara
 * dokunulmaz. Steam'de istek listesinden çıkarılanlar (ve hâlâ yalnızca istek listesinden gelenler) silinir.
 */
async function syncWishlist(
  db: SupabaseClient,
  userId: string,
  steamId: string,
  ownedAppIds: Set<number>,
): Promise<number> {
  let wishlist: { appid: number; dateAdded: number }[];
  try {
    wishlist = (await getWishlist(steamId)).filter((w) => !ownedAppIds.has(w.appid));
  } catch (e) {
    console.warn("İstek listesi alınamadı:", e);
    return 0;
  }

  const items = await getStoreItems(wishlist.map((w) => w.appid));
  const added = new Map(wishlist.map((w) => [`game:${w.appid}`, w.dateAdded]));
  const mediaIds = new Set<string>();

  for (let i = 0; i < items.length; i += CHUNK) {
    const { data: ids, error } = await db.rpc("upsert_media_batch", {
      p_source: "steam",
      p_items: items.slice(i, i + CHUNK),
    });
    if (error) throw error;
    const rows = ids as { external_id: string; media_id: string }[];
    rows.forEach((r) => mediaIds.add(r.media_id));

    const { data: existing } = await db
      .from("user_library")
      .select("media_id")
      .eq("user_id", userId)
      .in("media_id", rows.map((r) => r.media_id));
    const have = new Set((existing ?? []).map((e) => e.media_id));
    const fresh = rows
      .filter((r) => !have.has(r.media_id))
      .map((r) => ({
        user_id: userId,
        media_id: r.media_id,
        status: "planned",
        owned: false,
        source: "steam_wishlist",
        updated_at: new Date((added.get(r.external_id) ?? Date.now() / 1000) * 1000).toISOString(),
      }));
    if (fresh.length) {
      const { error: insErr } = await db.from("user_library").insert(fresh);
      if (insErr) throw insErr;
    }
  }

  // Steam'de istek listesinden çıkarılanları temizle.
  const stale = await allRows<{ media_id: string }>((from, to) =>
    db
      .from("user_library")
      .select("media_id")
      .eq("user_id", userId)
      .eq("source", "steam_wishlist")
      .eq("owned", false)
      .order("media_id")
      .range(from, to)
  );
  const toRemove = stale.map((s) => s.media_id).filter((id) => !mediaIds.has(id));
  // Parça parça: kimlikler adrese yazılıyor, uzun adres reddedilir.
  for (let i = 0; i < toRemove.length; i += 200) {
    await db.from("user_library").delete().eq("user_id", userId).in("media_id", toRemove.slice(i, i + 200));
  }

  return mediaIds.size;
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş yapmalısın", "You need to sign in") }, 401);
  const limited = await rateLimited(db, userId, "sync", 10, 600);
  if (limited) return limited;

  const { data: link } = await db
    .from("linked_accounts")
    .select("external_user_id")
    .eq("user_id", userId)
    .eq("platform", "steam")
    .maybeSingle();
  if (!link) return json({ error: L("Steam hesabı bağlı değil", "No Steam account is linked") }, 400);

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
        .select("media_id, source")
        .eq("user_id", userId)
        .in("media_id", mediaIds);
      if (exErr) throw exErr;
      const have = new Map((existing ?? []).map((e) => [e.media_id, e.source as string]));

      const now = new Date().toISOString();
      const fresh = [];
      const updates: { mediaId: string; g: SteamOwnedGame; steamOwned: boolean }[] = [];
      for (const g of chunk) {
        const mediaId = mediaIdByAppId.get(`game:${g.appid}`);
        if (!mediaId) continue;
        if (have.has(mediaId)) {
          // İstek listesinden gelip sonra satın alınan oyunlar da Steam'in yönetiminde sayılır.
          const src = have.get(mediaId);
          updates.push({ mediaId, g, steamOwned: src === "steam" || src === "steam_wishlist" });
        } else {
          fresh.push({
            user_id: userId,
            media_id: mediaId,
            status: statusFor(g),
            source: "steam",
            owned: true,
            owned_platform: "steam",
            playtime_minutes: g.playtime_forever,
            playtime_2weeks_minutes: g.playtime_2weeks ?? 0,
            // Son oynama zamanı varsa kütüphane sıralaması için onu kullan.
            updated_at: lastPlayed(g, now),
          });
        }
      }
      // Var olan kayıtlar: süreler her zaman; durum yalnızca kullanıcı değiştirmediyse güncellenir.
      for (let j = 0; j < updates.length; j += 50) {
        await Promise.all(
          updates.slice(j, j + 50).map(({ mediaId, g, steamOwned }) =>
            db
              .from("user_library")
              .update({
                owned: true,
                owned_platform: "steam",
                playtime_minutes: g.playtime_forever,
                playtime_2weeks_minutes: g.playtime_2weeks ?? 0,
                ...(steamOwned ? { status: statusFor(g), source: "steam", updated_at: lastPlayed(g, now) } : {}),
              })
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

    const wishlisted = await syncWishlist(db, userId, link.external_user_id, new Set(games.map((g) => g.appid)));

    await db
      .from("linked_accounts")
      .update({ last_synced_at: new Date().toISOString(), item_count: games.length })
      .eq("user_id", userId)
      .eq("platform", "steam");

    return json({ total: games.length, imported, updated, wishlisted });
  } catch (e) {
    console.error(e);
    return json({ error: L("Steam kütüphanesi aktarılamadı", "Couldn't import the Steam library") }, 500);
  }
}));
