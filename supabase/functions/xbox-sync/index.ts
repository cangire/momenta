// Bağlı Xbox hesabının oynadığı oyunları kütüphaneye aktarır (OpenXBL title history).
// Son 60 günde oynanan → Oynuyorum, diğerleri → Oynadım. Elle değiştirilen kayıtlara dokunulmaz.
// Gövdede {"unlink": true} gelirse bağlantıyı ve saklanan anahtarı siler.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { titleHistory, type XboxTitle } from "../_shared/openxbl.ts";
import type { CatalogItem } from "../_shared/tmdb.ts";
import { withLang, L } from "../_shared/i18n.ts";

const ACTIVE_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

function statusFor(t: XboxTitle): "in_progress" | "completed" {
  return t.lastPlayed && Date.now() - Date.parse(t.lastPlayed) < ACTIVE_WINDOW_MS ? "in_progress" : "completed";
}

function toItem(t: XboxTitle): CatalogItem {
  return {
    external_id: `game:${t.titleId}`,
    type: "game",
    title: t.name,
    original_title: null,
    year: null,
    poster_url: t.imageUrl,
    genres: [],
    metadata: { xbox_title_id: t.titleId },
  };
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş yapmalısın", "You need to sign in") }, 401);
  const limited = await rateLimited(db, userId, "sync", 10, 600);
  if (limited) return limited;

  let unlink = false;
  try {
    ({ unlink = false } = await req.json());
  } catch {
    // gövde yok
  }
  if (unlink) {
    await db.from("xbox_tokens").delete().eq("user_id", userId);
    await db.from("linked_accounts").delete().eq("user_id", userId).eq("platform", "xbox");
    return json({ ok: true });
  }

  const { data: token } = await db
    .from("xbox_tokens")
    .select("app_key, key_type")
    .eq("user_id", userId)
    .maybeSingle();
  if (!token) return json({ error: L("Xbox hesabı bağlı değil", "No Xbox account is linked") }, 400);

  try {
    const titles = await titleHistory(token.app_key, token.key_type);
    const { data: ids, error } = await db.rpc("upsert_media_batch", { p_source: "xbox", p_items: titles.map(toItem) });
    if (error) throw error;
    const mediaByTitle = new Map((ids as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));

    const { data: existing } = await db
      .from("user_library")
      .select("media_id, source")
      .eq("user_id", userId)
      .in("media_id", [...mediaByTitle.values()]);
    const have = new Map((existing ?? []).map((e) => [e.media_id, e.source as string]));

    const now = new Date().toISOString();
    const fresh = [];
    let updated = 0;
    for (const t of titles) {
      const mediaId = mediaByTitle.get(`game:${t.titleId}`);
      if (!mediaId) continue;
      const src = have.get(mediaId);
      if (src === undefined) {
        fresh.push({
          user_id: userId,
          media_id: mediaId,
          status: statusFor(t),
          source: "xbox",
          updated_at: t.lastPlayed ?? now,
        });
      } else if (src === "xbox") {
        await db
          .from("user_library")
          .update({ status: statusFor(t), updated_at: t.lastPlayed ?? now })
          .eq("user_id", userId)
          .eq("media_id", mediaId);
        updated++;
      }
    }
    if (fresh.length) {
      const { error: insErr } = await db.from("user_library").insert(fresh);
      if (insErr) throw insErr;
    }
    await db
      .from("linked_accounts")
      .update({ last_synced_at: now, item_count: titles.length })
      .eq("user_id", userId)
      .eq("platform", "xbox");

    return json({ total: titles.length, imported: fresh.length, updated });
  } catch (e) {
    console.error(e);
    return json({ error: L("Xbox oyunları aktarılamadı", "Couldn't import Xbox games"), detail: String(e).slice(0, 200) }, 500);
  }
}));
