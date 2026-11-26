// Hesabı kalıcı olarak siler (App Store kuralı: uygulama içinden hesap silme).
// auth.users silinince profiles → user_library, reviews, follows, recommendations, linked_accounts
// zincirleme (on delete cascade) silinir. Avatar dosyaları ayrıca temizlenir.

import { adminClient, cors, getUserId, json } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Yalnızca POST" }, 405);

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: "Giriş yapmalısın" }, 401);

  // Yanlışlıkla çağrılmasın: istemci açıkça onay göndermeli.
  let confirm = "";
  try {
    ({ confirm = "" } = await req.json());
  } catch {
    // gövde yok
  }
  if (confirm !== "SİL") return json({ error: "Onay eksik" }, 400);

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
    return json({ error: "Hesap silinemedi" }, 500);
  }
});
