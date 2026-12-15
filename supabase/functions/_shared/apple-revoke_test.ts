import { assert, assertEquals } from "jsr:@std/assert@1";
import { appleClientSecret, revokeAppleToken } from "./apple-revoke.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

async function testKeys() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const b64 = btoa(String.fromCharCode(...pkcs8));
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----`;
  return { pair, keys: { teamId: "TEAM123456", keyId: "KEY1234567", clientId: "app.momenta.web", privateKey: pem } };
}

const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

Deno.test("appleClientSecret: Apple'ın istediği alanlar, ES256 imzası doğrulanır", async () => {
  const { pair, keys } = await testKeys();
  const jwt = await appleClientSecret(keys, 1_800_000_000);
  const [h, p, s] = jwt.split(".");
  assertEquals(JSON.parse(new TextDecoder().decode(fromB64url(h))), { alg: "ES256", kid: "KEY1234567", typ: "JWT" });
  assertEquals(JSON.parse(new TextDecoder().decode(fromB64url(p))), {
    iss: "TEAM123456",
    iat: 1_800_000_000,
    exp: 1_800_000_300,
    aud: "https://appleid.apple.com",
    sub: "app.momenta.web",
  });
  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pair.publicKey,
    fromB64url(s),
    new TextEncoder().encode(`${h}.${p}`),
  );
  assert(ok);
});

Deno.test("appleClientSecret: sırda satır sonları \\n olarak saklanmış .p8 de okunur", async () => {
  const { keys } = await testKeys();
  const escaped = { ...keys, privateKey: keys.privateKey.replace(/\n/g, "\\n") };
  assertEquals((await appleClientSecret(escaped)).split(".").length, 3);
});

Deno.test("revokeAppleToken: doğru uç noktaya anahtar ve istemci sırrıyla gider", async () => {
  const { keys } = await testKeys();
  const stub = stubFetch(() => new Response("", { status: 200 }));
  try {
    assertEquals(await revokeAppleToken("r.token", keys), "revoked");
    assertEquals(stub.calls[0].url.href, "https://appleid.apple.com/auth/revoke");
    const body = new URLSearchParams(stub.calls[0].body);
    assertEquals(body.get("client_id"), "app.momenta.web");
    assertEquals(body.get("token"), "r.token");
    assertEquals(body.get("token_type_hint"), "refresh_token");
    assertEquals(body.get("client_secret")?.split(".").length, 3);
  } finally {
    stub.restore();
  }
});

Deno.test("revokeAppleToken: Apple hata verirse 'failed', anahtar yoksa 'skipped' (hesap silme engellenmez)", async () => {
  const { keys } = await testKeys();
  const stub = stubFetch(() => new Response('{"error":"invalid_client"}', { status: 400 }));
  try {
    assertEquals(await revokeAppleToken("r.token", keys), "failed");
  } finally {
    stub.restore();
  }
  assertEquals(await revokeAppleToken("r.token", null), "skipped");
});

Deno.test("appleClientSecret: Supabase için uzun süreli sır (180 gün) Apple'ın 6 ay sınırının altında", async () => {
  const { keys } = await testKeys();
  const jwt = await appleClientSecret(keys, 1_800_000_000, 180 * 24 * 3600);
  const payload = JSON.parse(new TextDecoder().decode(fromB64url(jwt.split(".")[1])));
  assertEquals(payload.exp - payload.iat, 15_552_000);
  assert(payload.exp - payload.iat <= 15_777_000);
});
