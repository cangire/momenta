// Xbox bağlamayı başlatır: tek kullanımlık istek kaydı açar ve tarayıcıda açılacak başlangıç adresini döner.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";

const ALLOWED_RETURN = /^(momenta|exp|exps):\/\//;

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // OpenXBL uygulaması henüz kurulmadıysa tarayıcıyı açmadan anlaşılır bir hata dön.
  if (!Deno.env.get("OPENXBL_PUBLIC_KEY")) return json({ error: "not_configured" }, 503);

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

  await db.from("xbox_link_requests").delete().lt("created_at", new Date(Date.now() - 15 * 60_000).toISOString());
  const nonce = crypto.randomUUID();
  const { error } = await db.from("xbox_link_requests").insert({ nonce, user_id: userId, return_url: returnUrl });
  if (error) return json({ error: L("İstek oluşturulamadı", "Couldn't create the request") }, 500);

  // OpenXBL'in giriş adresi bir "state" taşımıyor; bu yüzden önce kendi dönüş adresimize gidip
  // isteği tarayıcı çerezine yazıyor, sonra OpenXBL'e yönlendiriyoruz (bkz. xbox-callback).
  const base = Deno.env.get("SUPABASE_URL")!;
  return json({ url: `${base}/functions/v1/xbox-callback?start=${nonce}` });
}));
