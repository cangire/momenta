// Kişisel OpenXBL API anahtarıyla Xbox bağlama. xbl.io bazı ülkelerden (Türkiye dahil) giriş sayfasını
// engellediği için, anahtarını kendisi alabilen kullanıcılara alternatif yol. Anahtar doğrulanır ve
// yalnızca service_role'ün okuyabildiği tabloda saklanır.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { account } from "../_shared/openxbl.ts";

const KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: "Giriş yapmalısın" }, 401);
  const limited = await rateLimited(db, userId, "link", 10, 600);
  if (limited) return limited;

  let key = "";
  try {
    ({ key = "" } = await req.json());
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }
  key = String(key).trim();
  if (!KEY_RE.test(key)) return json({ error: "invalid_format" }, 400);

  let who: Awaited<ReturnType<typeof account>>;
  try {
    who = await account(key, "personal");
  } catch {
    return json({ error: "invalid_key" }, 400);
  }

  const { error } = await db.from("linked_accounts").upsert(
    { user_id: userId, platform: "xbox", external_user_id: who.xuid, display_name: who.gamertag, avatar_url: who.avatar },
    { onConflict: "user_id,platform" },
  );
  if (error) return json({ error: error.code === "23505" ? "taken" : "error" }, 409);
  await db
    .from("xbox_tokens")
    .upsert({ user_id: userId, app_key: key, key_type: "personal", updated_at: new Date().toISOString() });

  return json({ ok: true, gamertag: who.gamertag });
});
