// Kullanıcı adıyla giriş: kullanıcı adından e-postayı sunucuda bulur ve şifreyle oturum açar; oturum
// anahtarlarını döner (uygulama setSession ile kullanır). E-posta adresleri hiçbir zaman istemciye gitmez.
// Kullanıcı adı var mı yok mu belli olmasın diye hata mesajı hep aynı. Hesap başına 10 dakikada 10 deneme.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { adminClient, cors, json, rateLimited } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";

const wrong = () => L("Kullanıcı adı ya da şifre hatalı.", "Incorrect username or password.");

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let username = "";
  let password = "";
  // Bot koruması: Supabase Auth'ta CAPTCHA açıksa uygulamanın Turnstile jetonu girişe iletilir.
  let captchaToken: string | undefined;
  try {
    ({ username = "", password = "", captchaToken } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  username = String(username).trim().replace(/^@/, "").toLowerCase();
  password = String(password);
  if (!/^[a-z0-9_]{3,24}$/.test(username) || !password) return json({ error: wrong() }, 400);

  const db = adminClient();
  const { data: profile } = await db.from("profiles").select("id").eq("username", username).maybeSingle();
  if (!profile) return json({ error: wrong() }, 401);

  // Şifre denemelerine sınır (hesap başına).
  const limited = await rateLimited(db, profile.id, "username-login", 10, 600);
  if (limited) return json({ error: L("Çok fazla deneme. Birkaç dakika sonra tekrar dene.", "Too many attempts. Try again in a few minutes.") }, 429);

  const { data: user } = await db.auth.admin.getUserById(profile.id);
  const email = user?.user?.email;
  if (!email) return json({ error: wrong() }, 401);

  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.signInWithPassword({
    email,
    password,
    ...(typeof captchaToken === "string" && captchaToken ? { options: { captchaToken } } : {}),
  });
  if (error || !data.session) {
    if (error && /email not confirmed/i.test(error.message)) {
      return json({ error: L("E-postanı henüz doğrulamadın; e-postayla giriş yapıp gelen kodu gir.", "You haven't verified your email yet; sign in with email and enter the code you receive.") }, 403);
    }
    return json({ error: wrong() }, 401);
  }
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
}));
