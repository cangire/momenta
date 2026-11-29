// Apple'a doğrudan VoIP push (PushKit): birebir sesli sohbette gelen arama, uygulama kapalıyken de telefon araması
// gibi çalar. Expo'nun bildirim servisi VoIP göndermediği için APNs'e .p8 anahtarıyla (JWT, ES256) bağlanılır.
// Gizli değerler: APNS_KEY (.p8 içeriği), APNS_KEY_ID, APNS_TEAM_ID.

// deno-lint-ignore no-explicit-any
type Db = any;

const BUNDLE_ID = "app.momenta.mobile";

let cached: { jwt: string; at: number } | null = null;

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** APNs sağlayıcı anahtarı (JWT): en fazla 1 saat geçerli; 50 dakikada bir yenilenir. */
async function providerToken(): Promise<string | null> {
  const pem = Deno.env.get("APNS_KEY");
  const keyId = Deno.env.get("APNS_KEY_ID");
  const teamId = Deno.env.get("APNS_TEAM_ID");
  if (!pem || !keyId || !teamId) return null;
  if (cached && Date.now() - cached.at < 50 * 60 * 1000) return cached.jwt;
  const der = Uint8Array.from(
    atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")),
    (c) => c.charCodeAt(0),
  );
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) }));
  // WebCrypto ECDSA imzası zaten JWT'nin istediği ham r||s biçiminde.
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`)),
  );
  const jwt = `${head}.${body}.${b64url(sig)}`;
  cached = { jwt, at: Date.now() };
  return jwt;
}

/**
 * Kişilerin VoIP anahtarlarına arama push'u gönderir. Kaç cihaza ulaştığını döner (0: hiç anahtar yok ya da
 * yapılandırılmamış; çağıran normal bildirime düşer). Geçersiz anahtarlar silinir.
 */
export async function sendVoipCall(db: Db, userIds: string[], payload: Record<string, unknown>): Promise<number> {
  if (userIds.length === 0) return 0;
  const jwt = await providerToken().catch((e) => {
    console.warn("APNs anahtarı okunamadı:", e);
    return null;
  });
  if (!jwt) return 0;
  const { data: tokens } = await db.from("voip_tokens").select("token, sandbox").in("user_id", userIds).limit(20);
  let delivered = 0;
  await Promise.all(
    ((tokens ?? []) as { token: string; sandbox: boolean }[]).map(async (t) => {
      const host = t.sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
      try {
        const res = await fetch(`${host}/3/device/${t.token}`, {
          method: "POST",
          headers: {
            authorization: `bearer ${jwt}`,
            "apns-topic": `${BUNDLE_ID}.voip`,
            "apns-push-type": "voip",
            "apns-priority": "10",
            "apns-expiration": "0",
            "content-type": "application/json",
          },
          body: JSON.stringify({ aps: {}, ...payload }),
        });
        if (res.ok) {
          delivered++;
          return;
        }
        const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? String(res.status);
        console.warn("VoIP push gönderilemedi:", res.status, reason);
        if (res.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered") {
          await db.from("voip_tokens").delete().eq("token", t.token);
        }
      } catch (e) {
        console.warn("VoIP push hatası:", e);
      }
    }),
  );
  return delivered;
}
