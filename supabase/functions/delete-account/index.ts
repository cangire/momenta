// Hesabı kalıcı olarak siler (App Store kuralı: uygulama içinden hesap silme).
// auth.users silinince profiles → user_library, reviews, follows, recommendations, linked_accounts
// zincirleme (on delete cascade) silinir. Avatar dosyaları ayrıca temizlenir.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";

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

  try {
    const { data: files } = await db.storage.from("avatars").list(userId);
    if (files?.length) {
      await db.storage.from("avatars").remove(files.map((f) => `${userId}/${f.name}`));
    }

    const { error } = await db.auth.admin.deleteUser(userId);
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: L("Hesap silinemedi", "Couldn't delete the account") }, 500);
  }
}));
