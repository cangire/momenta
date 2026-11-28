// Kullanıcı adıyla giriş: kullanıcı adından e-postayı sunucuda bulur ve şifreyle oturum açar; oturum
// anahtarlarını döner (uygulama setSession ile kullanır). E-posta adresleri hiçbir zaman istemciye gitmez.
// Kullanıcı adı var mı yok mu belli olmasın diye hata mesajı hep aynı. Hesap başına 10 dakikada 10 deneme.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { adminClient, cors, json, rateLimited } from "../_shared/http.ts";

const WRONG = "Kullanıcı adı ya da şifre hatalı.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let username = "";
  let password = "";
  try {
    ({ username = "", password = "" } = await req.json());
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }
  username = String(username).trim().replace(/^@/, "").toLowerCase();
  password = String(password);
  if (!/^[a-z0-9_]{3,24}$/.test(username) || !password) return json({ error: WRONG }, 400);

  const db = adminClient();
  const { data: profile } = await db.from("profiles").select("id").eq("username", username).maybeSingle();
  if (!profile) return json({ error: WRONG }, 401);

  // Şifre denemelerine sınır (hesap başına).
  const limited = await rateLimited(db, profile.id, "username-login", 10, 600);
  if (limited) return json({ error: "Çok fazla deneme. Birkaç dakika sonra tekrar dene." }, 429);

  const { data: user } = await db.auth.admin.getUserById(profile.id);
  const email = user?.user?.email;
  if (!email) return json({ error: WRONG }, 401);

  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    if (error && /email not confirmed/i.test(error.message)) {
      return json({ error: "E-postanı henüz doğrulamadın; e-postayla giriş yapıp gelen kodu gir." }, 403);
    }
    return json({ error: WRONG }, 401);
  }
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
