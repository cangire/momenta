// Hesabı kalıcı olarak siler (App Store kuralı: uygulama içinden hesap silme).
// auth.users silinince profiles → user_library, reviews, follows, recommendations, linked_accounts
// zincirleme (on delete cascade) silinir. Avatar dosyaları ayrıca temizlenir.
// Çalınan bir oturumla silinmesin: son giriş (JWT `amr` zamanı) 15 dakikadan eskiyse `reauth_required` döner ve
// uygulama yeniden giriş ister. Yaş kapısında kalan hesaplar (yaş bilgisi yok / 13 altı) bu kontrolden muaf.
// Apple ile giriş yapılmışsa Apple bağlantısı da kaldırılır (App Store kuralı); iptal başarısız olsa da hesap silinir.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";
import { lastAuthAt } from "../_shared/recent-auth.ts";
import { revokeAppleToken } from "../_shared/apple-revoke.ts";

const RECENT_SECONDS = 15 * 60;


Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: L("Yalnızca POST", "POST only") }, 405);

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş yapmalısın", "You need to sign in") }, 401);
  const limited = await rateLimited(db, userId, "delete-account", 3, 3600);
  if (limited) return limited;

  // Yanlışlıkla çağrılmasın: istemci açıkça onay göndermeli.
  let confirm = "";
  try {
    ({ confirm = "" } = await req.json());
  } catch {
    // gövde yok
  }
  if (confirm !== "SİL") return json({ error: L("Onay eksik", "Confirmation missing") }, 400);

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const authAt = lastAuthAt(token);
  if (!authAt || Date.now() / 1000 - authAt > RECENT_SECONDS) {
    const { data: age } = await db.from("age_checks").select("band").eq("user_id", userId).maybeSingle();
    const gated = !age || age.band === null || age.band === "under13";
    if (!gated) return json({ error: "reauth_required" }, 403);
  }

  try {
    const { data: files } = await db.storage.from("avatars").list(userId);
    if (files?.length) {
      await db.storage.from("avatars").remove(files.map((f) => `${userId}/${f.name}`));
    }

    const { data: apple } = await db.from("apple_tokens").select("refresh_token").eq("user_id", userId).maybeSingle();
    if (apple?.refresh_token) console.log(`Apple bağlantısı: ${await revokeAppleToken(apple.refresh_token)}`);

    const { error } = await db.auth.admin.deleteUser(userId);
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: L("Hesap silinemedi", "Couldn't delete the account") }, 500);
  }
}));
