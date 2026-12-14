import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { clientKey, getUserId, internalOnly, json, pokeSendPush, rateLimited } from "./http.ts";

// Sahte veritabanı istemcisi: rpc çağrılarını kaydeder, verilen yanıtı döner.
function fakeDb(rpcResult: { data?: unknown; error?: unknown } = {}, user?: { id: string } | null) {
  const calls: { fn: string; args: unknown }[] = [];
  return {
    calls,
    rpc: (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return Promise.resolve({ data: rpcResult.data ?? null, error: rpcResult.error ?? null });
    },
    auth: {
      getUser: (token: string) =>
        Promise.resolve(
          user && token === "iyi"
            ? { data: { user }, error: null }
            : { data: { user: null }, error: { message: "geçersiz" } },
        ),
    },
  };
}
const req = (headers: Record<string, string> = {}) => new Request("http://x/fn", { method: "POST", headers });

Deno.test("json: durum kodu, JSON ve CORS başlıkları", async () => {
  const res = json({ ok: true }, 201);
  assertEquals(res.status, 201);
  assertEquals(res.headers.get("Content-Type"), "application/json");
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await res.json(), { ok: true });
});

Deno.test("getUserId: başlık yoksa ya da anahtar geçersizse null", async () => {
  // deno-lint-ignore no-explicit-any
  const db = fakeDb({}, { id: "u1" }) as any;
  assertEquals(await getUserId(req(), db), null);
  assertEquals(await getUserId(req({ Authorization: "Bearer kötü" }), db), null);
  assertEquals(await getUserId(req({ Authorization: "bearer iyi" }), db), "u1");
});

Deno.test("clientKey: IP'nin kendisi değil, tuzlu özetten UUID", async () => {
  const a = await clientKey(req({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }), "giris");
  assert(a && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(a));
  assert(!a.includes("1.2.3.4"));
  // Yalnızca ilk (istemci) IP sayılır; aynı IP aynı anahtarı verir.
  assertEquals(await clientKey(req({ "x-forwarded-for": "1.2.3.4" }), "giris"), a);
  assertEquals(await clientKey(req({ "x-real-ip": "1.2.3.4" }), "giris"), a);
  // Başka uç (tuz) başka anahtar.
  assertNotEquals(await clientKey(req({ "x-forwarded-for": "1.2.3.4" }), "kayit"), a);
  assertEquals(await clientKey(req(), "giris"), null);
});

Deno.test("rateLimited: sınır aşılınca 429, değilse null; RPC'ye doğru argümanlar", async () => {
  const over = fakeDb({ data: false });
  // deno-lint-ignore no-explicit-any
  const res = await rateLimited(over as any, "u1", "ara", 30, 60);
  assertEquals(res?.status, 429);
  assertEquals(over.calls[0], {
    fn: "hit_rate_limit",
    args: { p_user: "u1", p_bucket: "ara", p_limit: 30, p_window_seconds: 60 },
  });
  // deno-lint-ignore no-explicit-any
  assertEquals(await rateLimited(fakeDb({ data: true }) as any, "u1", "ara", 30, 60), null);
});

Deno.test("rateLimited: sınır kontrolü hata verirse istek engellenmez (fail-open)", async () => {
  // deno-lint-ignore no-explicit-any
  assertEquals(await rateLimited(fakeDb({ error: { message: "db" } }) as any, "u1", "ara", 30, 60), null);
});

Deno.test("internalOnly: gizli başlık yoksa veritabanına sorulmadan 403", async () => {
  const db = fakeDb({ data: true });
  assertEquals((await internalOnly(req(), db))?.status, 403);
  assertEquals(db.calls.length, 0);
});

Deno.test("internalOnly: yanlış anahtar ya da doğrulama hatası 403, doğru anahtar geçer", async () => {
  assertEquals((await internalOnly(req({ "x-internal-secret": "wrong" }), fakeDb({ data: false })))?.status, 403);
  assertEquals(
    (await internalOnly(req({ "x-internal-secret": "x" }), fakeDb({ error: { message: "db" } })))?.status,
    403,
  );
  const ok = fakeDb({ data: true });
  assertEquals(await internalOnly(req({ "x-internal-secret": "right" }), ok), null);
  assertEquals(ok.calls[0], { fn: "internal_secret_ok", args: { p: "right" } });
});

Deno.test("pokeSendPush: ağ hatası dışarı sızmaz", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error("ağ yok"));
  try {
    await pokeSendPush(fakeDb({ data: { "x-internal-secret": "s" } }));
  } finally {
    globalThis.fetch = realFetch;
  }
});
