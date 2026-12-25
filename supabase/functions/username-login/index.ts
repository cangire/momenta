// Kullanıcı adıyla giriş: kullanıcı adından e-postayı sunucuda bulur ve şifreyle oturum açar; oturum
// anahtarlarını döner (uygulama setSession ile kullanır). E-posta adresleri hiçbir zaman istemciye gitmez.
// Kullanıcı adı var mı yok mu belli olmasın diye hata mesajı hep aynı. Deneme sınırları: cihaz (IP) başına
// 10 dakikada 30, cihaz + hesap başına 10 dakikada 10, hesap başına saatte 50 (başkası bir hesabı kolayca
// kilitleyemesin, dağıtık deneme de sınırlansın).

import { createClient } from "jsr:@supabase/supabase-js@2";
import { adminClient, clientKey, cors, json, rateLimited } from "../_shared/http.ts";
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
  const tooMany = () =>
    json({ error: L("Çok fazla deneme. Birkaç dakika sonra tekrar dene.", "Too many attempts. Try again in a few minutes.") }, 429);
  const device = await clientKey(req, "username-login");
  if (device && (await rateLimited(db, device, "username-login-ip", 30, 600))) return tooMany();

  const { data: profile } = await db.from("profiles").select("id").eq("username", username).maybeSingle();
  if (!profile) return json({ error: wrong() }, 401);

  // Şifre denemelerine sınır: cihaz + hesap başına sıkı, hesap başına (her yerden) gevşek.
  const pair = await clientKey(req, `username-login:${profile.id}`);
  if (pair && (await rateLimited(db, pair, "username-login-pair", 10, 600))) return tooMany();
  if (await rateLimited(db, profile.id, "username-login", 50, 3600)) return tooMany();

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
    if (error && /banned/i.test(error.message)) {
      return json({ error: L("Hesabın topluluk kurallarına aykırı davranış nedeniyle donduruldu ya da kapatıldı. İtiraz için: destek@mymomenta.app", "Your account is suspended or closed for violating the community guidelines. To appeal: destek@mymomenta.app") }, 403);
    }
    return json({ error: wrong() }, 401);
  }
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
}));
