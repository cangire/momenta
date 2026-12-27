import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { assertEquals } from "jsr:@std/assert@1";
import { notSuggestedIds } from "./not-suggested.ts";

const db = (result: unknown) => {
  const q = { select: () => q, eq: () => q, order: () => q, limit: () => Promise.resolve(result) };
  return { from: () => q } as unknown as SupabaseClient;
};

Deno.test("notSuggestedIds: kimlikler kümeye; okunamazsa boş (öneriler durmasın)", async () => {
  assertEquals(await notSuggestedIds(db({ data: [{ media_id: "a" }], error: null }), "u"), new Set(["a"]));
  assertEquals(await notSuggestedIds(db({ data: null, error: { message: "ağ" } }), "u"), new Set());
});
