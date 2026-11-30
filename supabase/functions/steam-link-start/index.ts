// Steam bağlamayı başlatır: tek kullanımlık bir istek kaydı açar ve Steam giriş URL'ini döner.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { buildOpenIdUrl } from "../_shared/steam.ts";
import { withLang, L } from "../_shared/i18n.ts";

// Uygulamaya dönüş adresi yalnızca uygulamanın kendi şemaları olabilir (açık yönlendirmeyi önler).
const ALLOWED_RETURN = /^(momenta|exp|exps):\/\//;

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş yapmalısın", "You need to sign in") }, 401);
  const limited = await rateLimited(db, userId, "link", 10, 600);
  if (limited) return limited;

  let returnUrl = "";
  try {
    ({ returnUrl = "" } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  if (!ALLOWED_RETURN.test(returnUrl)) return json({ error: L("Geçersiz dönüş adresi", "Invalid return address") }, 400);

  // Eski, tamamlanmamış istekleri temizle.
  await db.from("steam_link_requests").delete().lt("created_at", new Date(Date.now() - 15 * 60_000).toISOString());

  const nonce = crypto.randomUUID();
  const { error } = await db.from("steam_link_requests").insert({ nonce, user_id: userId, return_url: returnUrl });
  if (error) return json({ error: L("İstek oluşturulamadı", "Couldn't create the request") }, 500);

  const base = Deno.env.get("SUPABASE_URL")!;
  const returnTo = `${base}/functions/v1/steam-callback?state=${nonce}`;
  return json({ url: buildOpenIdUrl(returnTo, base) });
}));
