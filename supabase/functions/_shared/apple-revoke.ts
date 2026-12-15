// Apple ile giriş yapan hesap silinirken Apple bağlantısını kaldırır (App Store kuralı 5.1.1(v)):
// https://appleid.apple.com/auth/revoke. İstemci sırrı, Apple'ın verdiği .p8 anahtarıyla imzalı kısa ömürlü bir
// ES256 JWT'dir (her istekte yeniden üretilir). Sırlar: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_SERVICES_ID,
// APPLE_PRIVATE_KEY (.p8 içeriği). Tanımlı değilse iptal atlanır (hesap yine silinir), loga yazılır.

const b64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let s = "";
  for (const b of raw) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

export interface AppleKeys {
  teamId: string;
  keyId: string;
  clientId: string;
  privateKey: string;
}

/**
 * Apple'ın istediği istemci sırrı (ES256 JWT). İptal isteği için 5 dakika; Supabase'in Apple sağlayıcısına girilen sır
 * için en fazla 6 ay (scripts/apple-client-secret.ts).
 */
export async function appleClientSecret(
  keys: AppleKeys,
  nowSeconds = Math.floor(Date.now() / 1000),
  ttlSeconds = 300,
): Promise<string> {
  const header = b64url(JSON.stringify({ alg: "ES256", kid: keys.keyId, typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: keys.teamId,
      iat: nowSeconds,
      exp: nowSeconds + ttlSeconds,
      aud: "https://appleid.apple.com",
      sub: keys.clientId,
    }),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(keys.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

export function appleKeysFromEnv(): AppleKeys | null {
  const teamId = Deno.env.get("APPLE_TEAM_ID");
  const keyId = Deno.env.get("APPLE_KEY_ID");
  const clientId = Deno.env.get("APPLE_SERVICES_ID");
  const privateKey = Deno.env.get("APPLE_PRIVATE_KEY");
  return teamId && keyId && clientId && privateKey ? { teamId, keyId, clientId, privateKey } : null;
}

export type RevokeResult = "revoked" | "skipped" | "failed";

/** Yenileme anahtarını Apple'da iptal eder. Hata hesabın silinmesini engellemez; sonuç döner. */
export async function revokeAppleToken(refreshToken: string, keys = appleKeysFromEnv()): Promise<RevokeResult> {
  if (!keys) {
    console.warn("Apple anahtarları tanımlı değil: Apple bağlantısı iptal edilmedi");
    return "skipped";
  }
  try {
    const body = new URLSearchParams({
      client_id: keys.clientId,
      client_secret: await appleClientSecret(keys),
      token: refreshToken,
      token_type_hint: "refresh_token",
    });
    const res = await fetch("https://appleid.apple.com/auth/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`Apple iptal hatası: ${res.status} ${await res.text().catch(() => "")}`);
      return "failed";
    }
    return "revoked";
  } catch (e) {
    console.error(e);
    return "failed";
  }
}
