import { assertEquals } from "jsr:@std/assert@1";
import { aiAllowed, aiPausedResponse, resetAiGateCache } from "./ai-gate.ts";

const fake = (data: unknown, calls: { n: number }) => ({
  rpc: () => {
    calls.n++;
    return Promise.resolve({ data, error: null });
  },
});

Deno.test("aiAllowed: false dönerse kapalı, sonuç 60 sn önbellekte", async () => {
  resetAiGateCache();
  const calls = { n: 0 };
  const db = fake(false, calls);
  assertEquals(await aiAllowed(db, 1000), false);
  assertEquals(await aiAllowed(db, 30_000), false);
  assertEquals(calls.n, 1);
  assertEquals(await aiAllowed(db, 62_000), false);
  assertEquals(calls.n, 2);
});

Deno.test("aiAllowed: true ve hata durumunda izin verir", async () => {
  resetAiGateCache();
  assertEquals(await aiAllowed(fake(true, { n: 0 }), 0), true);
  resetAiGateCache();
  const failing = { rpc: () => Promise.reject(new Error("x")) };
  assertEquals(await aiAllowed(failing, 0), true);
});

Deno.test("aiPausedResponse: kapalıyken 503 ai_paused", async () => {
  resetAiGateCache();
  const res = await aiPausedResponse(fake(false, { n: 0 }));
  assertEquals(res?.status, 503);
  assertEquals((await res!.json()).error, "ai_paused");
  resetAiGateCache();
  assertEquals(await aiPausedResponse(fake(true, { n: 0 })), null);
});
