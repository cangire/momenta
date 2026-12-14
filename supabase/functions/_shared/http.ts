import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { L } from "./i18n.ts";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region, x-title-mode",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** service_role ile çalışan istemci — RLS'i atlar, yalnızca doğrulanmış işlemler için kullan. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

/** İsteği yapan oturum açmış kullanıcının kimliği; yoksa null. */
export async function getUserId(req: Request, db: SupabaseClient): Promise<string | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

/**
 * İsteği yapan cihazın (IP) anahtarı: IP + `salt`'ın özetinden üretilen UUID (IP'nin kendisi saklanmaz).
 * Oturumsuz uçlarda (ör. kullanıcı adıyla giriş) `rateLimited` için. IP bilinmiyorsa null.
 */
export async function clientKey(req: Request, salt: string): Promise<string | null> {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  if (!ip) return null;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`)));
  const h = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * Kullanıcı başına istek sınırı (sabit pencere). Aşıldıysa 429 yanıtı döner, aşılmadıysa null.
 * Sınır kontrolü başarısız olursa isteği engellemez (sınır, servisin kendisinden önemli değil).
 */
export async function rateLimited(
  db: SupabaseClient,
  userId: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<Response | null> {
  const { data, error } = await db.rpc("hit_rate_limit", {
    p_user: userId,
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error || data !== false) return null;
  return json({ error: L("Çok hızlı istek gönderiyorsun, biraz bekleyip tekrar dene.", "You're sending requests too fast; wait a moment and try again.") }, 429);
}

/**
 * Gece işleri ve send-push yalnızca veritabanından (pg_cron / tetikleyiciler) çağrılabilir: istekte
 * vault'taki gizli anahtar `x-internal-secret` başlığında olmalı. Değilse 403 döner.
 */
// deno-lint-ignore no-explicit-any
export async function internalOnly(req: Request, db: any): Promise<Response | null> {
  const given = req.headers.get("x-internal-secret");
  if (!given) return json({ error: L("Yetkisiz", "Unauthorized") }, 403);
  const { data } = await db.rpc("internal_secret_ok", { p: given });
  return data === true ? null : json({ error: L("Yetkisiz", "Unauthorized") }, 403);
}

/** send-push'u dürt (gizli başlıkla). Hata olursa sessizce geç: bildirimler uygulama içinde de görünür. */
// deno-lint-ignore no-explicit-any
export async function pokeSendPush(db: any): Promise<void> {
  try {
    const { data: headers } = await db.rpc("internal_headers");
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-push`, {
      method: "POST",
      headers: headers ?? { "Content-Type": "application/json" },
      body: "{}",
    });
  } catch {
    // yoksay
  }
}
