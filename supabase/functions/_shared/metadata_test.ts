import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { canServeOld, mergeMetadata, metadataDiff } from "./metadata.ts";

Deno.test("metadataDiff: yalnızca değişenler yazılır, kalkanlar silinir", () => {
  const before = { a: 1, b: { x: 1 }, c: "eski", d: [1], e: true };
  const after = { a: 1, b: { x: 2 }, c: undefined, d: [1], f: null };
  assertEquals(metadataDiff(before, after), { patch: { b: { x: 2 }, f: null }, remove: ["c", "e"] });
});

Deno.test("mergeMetadata: değişiklik yoksa çağırmaz, hatayı yutmaz", async () => {
  const calls: unknown[] = [];
  let error: unknown = null;
  const db = {
    rpc: (name: string, args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve({ error });
    },
  } as unknown as SupabaseClient;
  await mergeMetadata(db, "m", {});
  assertEquals(calls, []);
  await mergeMetadata(db, "m", { a: 1 });
  assertEquals(calls, [["merge_media_metadata", { p_id: "m", p_patch: { a: 1 }, p_remove: [] }]]);
  error = new Error("ağ");
  await assertRejects(() => mergeMetadata(db, "m", { a: 2 }));
});

Deno.test("canServeOld: hiç çekilmemiş ya da 30 günden eski gösterilmez", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  assertEquals(canServeOld(0, now), false);
  assertEquals(canServeOld(Date.parse("2026-12-20T12:00:00Z"), now), true);
  assertEquals(canServeOld(Date.parse("2026-11-20T12:00:00Z"), now), false);
});
