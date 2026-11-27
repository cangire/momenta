// Xbox bağlama tarayıcı akışı (JWT'siz):
//  1) ?start=<nonce>  → isteği çerezle hatırla, OpenXBL girişine yönlendir
//  2) ?code=<kod>     → OpenXBL'den dönüş: çerezdeki istekle kullanıcıyı bul, kodu anahtara çevir,
//                       hesabı bağla, uygulamaya dön.

import { adminClient } from "../_shared/http.ts";
import { authUrl, claim } from "../_shared/openxbl.ts";

const COOKIE = "momenta_xbl";
const UUID_RE = /^[0-9a-f-]{36}$/i;

function redirect(url: string, extraHeaders: Record<string, string> = {}) {
  return new Response(null, { status: 302, headers: { Location: url, ...extraHeaders } });
}

function withStatus(returnUrl: string, status: string) {
  const u = new URL(returnUrl);
  u.searchParams.set("status", status);
  return u.toString();
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const db = adminClient();
  const cookiePath = "/functions/v1/xbox-callback";

  if (!Deno.env.get("OPENXBL_PUBLIC_KEY")) {
    return new Response("Xbox bağlantısı henüz yapılandırılmadı.", { status: 503 });
  }

  const start = url.searchParams.get("start");
  if (start) {
    if (!UUID_RE.test(start)) return new Response("Geçersiz istek", { status: 400 });
    return redirect(authUrl(), {
      "Set-Cookie": `${COOKIE}=${start}; Path=${cookiePath}; Max-Age=900; HttpOnly; Secure; SameSite=Lax`,
    });
  }

  const nonce = (req.headers.get("cookie") ?? "").match(new RegExp(`${COOKIE}=([0-9a-f-]{36})`))?.[1];
  if (!nonce) return new Response("Bağlantı isteği bulunamadı. Uygulamadan tekrar dene.", { status: 400 });

  const { data: request } = await db
    .from("xbox_link_requests")
    .select("user_id, return_url, created_at")
    .eq("nonce", nonce)
    .maybeSingle();
  await db.from("xbox_link_requests").delete().eq("nonce", nonce);
  const clearCookie = { "Set-Cookie": `${COOKIE}=; Path=${cookiePath}; Max-Age=0; HttpOnly; Secure; SameSite=Lax` };
  if (!request) return new Response("Bağlantı isteğinin süresi doldu. Uygulamadan tekrar dene.", { status: 400 });

  const code = url.searchParams.get("code");
  if (!code) return redirect(withStatus(request.return_url, "cancelled"), clearCookie);

  try {
    const c = await claim(code);
    const { error } = await db.from("linked_accounts").upsert(
      {
        user_id: request.user_id,
        platform: "xbox",
        external_user_id: c.xuid,
        display_name: c.gamertag,
        avatar_url: c.avatar,
      },
      { onConflict: "user_id,platform" },
    );
    if (error) return redirect(withStatus(request.return_url, error.code === "23505" ? "taken" : "error"), clearCookie);
    await db.from("xbox_tokens").upsert({ user_id: request.user_id, app_key: c.appKey, updated_at: new Date().toISOString() });
    return redirect(withStatus(request.return_url, "ok"), clearCookie);
  } catch (e) {
    console.error(e);
    return redirect(withStatus(request.return_url, "error"), clearCookie);
  }
});
