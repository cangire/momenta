// Kişi sayfası (bkz. _shared/person-works.ts).

import { adminClient, cors, json, getUserId } from "../_shared/http.ts";
import { loadPerson, PERSON_ID_RE } from "../_shared/person-works.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Dış API kotalarını korumak için yalnızca oturum açmış kullanıcılar (uygulama her zaman oturumla çağırır).
  if (!(await getUserId(req, adminClient()))) return json({ error: "Giriş gerekli" }, 401);

  let id = "";
  try {
    ({ id = "" } = await req.json());
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }
  if (!PERSON_ID_RE.test(id)) return json({ error: "Geçersiz kişi kimliği" }, 400);

  try {
    const person = await loadPerson(adminClient(), id);
    if (!person) return json({ error: "Kişi bulunamadı" }, 404);
    return json(person);
  } catch (e) {
    console.error(e);
    return json({ error: "Kişi bilgisi alınamadı" }, 500);
  }
});
