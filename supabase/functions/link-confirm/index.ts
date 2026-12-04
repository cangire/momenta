// Steam / Xbox bağlamasının son adımı: tarayıcı akışı uygulamaya tek kullanımlık bir onay koduyla döner; uygulama
// kodu oturumuyla buraya gönderir. Hesap yalnızca isteği başlatan kullanıcı onaylarsa bağlanır — başkasına gönderilen
// bir bağlantı isteğinde kodu kurbanın uygulaması alır, kimlikler tutmaz ve hiçbir şey bağlanmaz.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";

const UUID_RE = /^[0-9a-f-]{36}$/i;

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: L("Yalnızca POST", "POST only") }, 405);

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş yapmalısın", "You need to sign in") }, 401);
  const limited = await rateLimited(db, userId, "link-confirm", 20, 600);
  if (limited) return limited;

  let code = "";
  try {
    ({ code = "" } = await req.json());
  } catch {
    // gövde yok
  }
  if (!UUID_RE.test(code)) return json({ status: "error" }, 400);

  const { data: p } = await db.from("pending_links").select("*").eq("code", code).maybeSingle();
  if (!p) return json({ status: "expired" });
  await db.from("pending_links").delete().eq("code", code);
  if (p.user_id !== userId) return json({ status: "mismatch" });
  if (Date.now() - Date.parse(p.created_at) > 15 * 60_000) return json({ status: "expired" });

  const { error } = await db.from("linked_accounts").upsert(
    {
      user_id: userId,
      platform: p.platform,
      external_user_id: p.external_user_id,
      display_name: p.display_name,
      avatar_url: p.avatar_url,
    },
    { onConflict: "user_id,platform" },
  );
  // 23505: bu oyun hesabı başka bir Momenta hesabına bağlı.
  if (error) return json({ status: error.code === "23505" ? "taken" : "error" });
  if (p.platform === "xbox" && p.app_key) {
    await db.from("xbox_tokens").upsert({ user_id: userId, app_key: p.app_key, updated_at: new Date().toISOString() });
  }
  return json({ status: "ok" });
}));
