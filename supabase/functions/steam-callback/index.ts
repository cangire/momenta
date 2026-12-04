// Steam girişinden dönüş noktası (JWT'siz çağrılır; kimliği tek kullanımlık `state` taşır).
// Steam'e doğrulatır, kimliği bekleyen bağlantı olarak kaydeder ve uygulamaya tek kullanımlık onay koduyla döner.
// Hesap ancak isteği başlatan kullanıcı kendi oturumuyla `link-confirm`'e bu kodu gönderince bağlanır: başkasına
// gönderilen bir bağlantı isteğiyle kurbanın Steam hesabı saldırganın hesabına bağlanamaz.

import { adminClient } from "../_shared/http.ts";
import { getSteamProfile, verifyOpenId } from "../_shared/steam.ts";
import { withLang, L } from "../_shared/i18n.ts";

function redirect(url: string, params: Record<string, string>) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { Location: u.toString() } });
}

Deno.serve(withLang(async (req) => {
  const url = new URL(req.url);
  const nonce = url.searchParams.get("state") ?? "";
  const db = adminClient();

  // İsteği bul ve hemen sil (tek kullanımlık).
  const { data: request } = await db
    .from("steam_link_requests")
    .select("user_id, return_url, created_at")
    .eq("nonce", nonce)
    .maybeSingle();
  if (!request) return new Response(L("Bağlantı isteği bulunamadı veya süresi doldu.", "Link request not found or expired."), { status: 400 });
  await db.from("steam_link_requests").delete().eq("nonce", nonce);

  if (Date.now() - Date.parse(request.created_at) > 15 * 60_000) {
    return redirect(request.return_url, { status: "expired" });
  }

  try {
    const expected = `${Deno.env.get("SUPABASE_URL")}/functions/v1/steam-callback?state=${nonce}`;
    const steamId = await verifyOpenId(url.searchParams, expected);
    if (!steamId) return redirect(request.return_url, { status: "cancelled" });

    const profile = await getSteamProfile(steamId);
    const { data: pending, error } = await db
      .from("pending_links")
      .insert({
        user_id: request.user_id,
        platform: "steam",
        external_user_id: steamId,
        display_name: profile?.name ?? null,
        avatar_url: profile?.avatarUrl ?? null,
      })
      .select("code")
      .single();
    if (error || !pending) return redirect(request.return_url, { status: "error" });
    return redirect(request.return_url, { status: "confirm", code: pending.code });
  } catch (e) {
    console.error(e);
    return redirect(request.return_url, { status: "error" });
  }
}));
