// Xbox bağlama tarayıcı akışı (JWT'siz):
//  1) ?start=<nonce>  → isteği çerezle hatırla, OpenXBL girişine yönlendir
//  2) ?code=<kod>     → OpenXBL'den dönüş: çerezdeki istekle kullanıcıyı bul, kodu anahtara çevir,
//                       bekleyen bağlantı olarak kaydet, uygulamaya tek kullanımlık onay koduyla dön.
//  Hesap ancak isteği başlatan kullanıcı kendi oturumuyla `link-confirm`'e kodu gönderince bağlanır
//  (başkasına gönderilen `?start=` bağlantısıyla kurbanın Xbox hesabı saldırgana bağlanamaz).

import { adminClient } from "../_shared/http.ts";
import { authUrl, claim } from "../_shared/openxbl.ts";
import { withLang, L } from "../_shared/i18n.ts";

const COOKIE = "momenta_xbl";
const UUID_RE = /^[0-9a-f-]{36}$/i;

function redirect(url: string, extraHeaders: Record<string, string> = {}) {
  return new Response(null, { status: 302, headers: { Location: url, ...extraHeaders } });
}

function withStatus(returnUrl: string, status: string, code?: string) {
  const u = new URL(returnUrl);
  u.searchParams.set("status", status);
  if (code) u.searchParams.set("code", code);
  return u.toString();
}

Deno.serve(withLang(async (req) => {
  const url = new URL(req.url);
  const db = adminClient();
  const cookiePath = "/functions/v1/xbox-callback";

  if (!Deno.env.get("OPENXBL_PUBLIC_KEY")) {
    return new Response(L("Xbox bağlantısı henüz yapılandırılmadı.", "Xbox linking isn't configured yet."), { status: 503 });
  }

  const start = url.searchParams.get("start");
  if (start) {
    if (!UUID_RE.test(start)) return new Response(L("Geçersiz istek", "Invalid request"), { status: 400 });
    return redirect(authUrl(), {
      "Set-Cookie": `${COOKIE}=${start}; Path=${cookiePath}; Max-Age=900; HttpOnly; Secure; SameSite=Lax`,
    });
  }

  const nonce = (req.headers.get("cookie") ?? "").match(new RegExp(`${COOKIE}=([0-9a-f-]{36})`))?.[1];
  if (!nonce) return new Response(L("Bağlantı isteği bulunamadı. Uygulamadan tekrar dene.", "Link request not found. Try again from the app."), { status: 400 });

  const { data: request } = await db
    .from("xbox_link_requests")
    .select("user_id, return_url, created_at")
    .eq("nonce", nonce)
    .maybeSingle();
  await db.from("xbox_link_requests").delete().eq("nonce", nonce);
  const clearCookie = { "Set-Cookie": `${COOKIE}=; Path=${cookiePath}; Max-Age=0; HttpOnly; Secure; SameSite=Lax` };
  if (!request) return new Response(L("Bağlantı isteğinin süresi doldu. Uygulamadan tekrar dene.", "The link request has expired. Try again from the app."), { status: 400 });

  const code = url.searchParams.get("code");
  if (!code) return redirect(withStatus(request.return_url, "cancelled"), clearCookie);

  try {
    const c = await claim(code);
    const { data: pending, error } = await db
      .from("pending_links")
      .insert({
        user_id: request.user_id,
        platform: "xbox",
        external_user_id: c.xuid,
        display_name: c.gamertag,
        avatar_url: c.avatar,
        app_key: c.appKey,
      })
      .select("code")
      .single();
    if (error || !pending) return redirect(withStatus(request.return_url, "error"), clearCookie);
    return redirect(withStatus(request.return_url, "confirm", pending.code), clearCookie);
  } catch (e) {
    console.error(e);
    return redirect(withStatus(request.return_url, "error"), clearCookie);
  }
}));
