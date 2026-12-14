import { assertEquals } from "jsr:@std/assert@1";
import { fillMomentaRatings, momentaRatings } from "./momenta-rating.ts";

const ratings = new Map([
  ["a", { rating: 8.7, votes: 6 }],
  ["b", { rating: 6.1, votes: 12 }],
]);

Deno.test("kaynak puanı olmayana Momenta puanı yazılır", () => {
  const [a] = fillMomentaRatings([{ id: "a", voteAverage: null as number | null, voteCount: 0 }], ratings);
  assertEquals(a, { id: "a", voteAverage: 8.7, voteCount: 6, ratingSource: "momenta" });
});

Deno.test("kaynak puanı varsa dokunulmaz; Momenta puanı yoksa aynen kalır", () => {
  const src = { id: "b", voteAverage: 7.9, voteCount: 900 };
  const none = { id: "c", voteAverage: null as number | null, voteCount: 0 };
  assertEquals(fillMomentaRatings([src, none], ratings), [src, none]);
});

Deno.test("momentaRatings: tekrar ve boş id atılır, hata boş döner", async () => {
  let sent: unknown = null;
  const ok = {
    rpc: (_: string, args: { p_ids: string[] }) => {
      sent = args.p_ids;
      return Promise.resolve({ data: [{ media_id: "a", rating: "8.7", votes: 6 }], error: null });
    },
  };
  const got = await momentaRatings(ok, ["a", "a", "", "b"]);
  assertEquals(sent, ["a", "b"]);
  assertEquals(got.get("a"), { rating: 8.7, votes: 6 });
  const bad = { rpc: () => Promise.resolve({ data: null, error: new Error("x") }) };
  assertEquals((await momentaRatings(bad, ["a"])).size, 0);
  assertEquals((await momentaRatings(ok, [])).size, 0);
});
