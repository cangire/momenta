import { assertEquals } from "jsr:@std/assert";
import { parseSteamReviews, pickSteamBatch, steamGenres, steamPositiveOf } from "./steam.ts";

const summary = (total_positive: number, total_reviews: number) => ({
  response: {
    query_summary: { review_score: 9, total_positive, total_negative: total_reviews - total_positive, total_reviews },
  },
});

Deno.test("olumlu oran yuvarlanır", () => {
  assertEquals(parseSteamReviews(summary(173392, 175378)), { positive_pct: 99, total: 175378 });
  assertEquals(parseSteamReviews(summary(7, 10)), { positive_pct: 70, total: 10 });
});

Deno.test("az inceleme ya da bozuk yanıt yok sayılır", () => {
  assertEquals(parseSteamReviews(summary(5, 9)), null);
  assertEquals(parseSteamReviews({ response: {} }), null); // bilinmeyen oyun
  assertEquals(parseSteamReviews(null), null);
  assertEquals(parseSteamReviews(summary(20, 10)), null);
});

Deno.test("kayıttan oran okunur", () => {
  assertEquals(steamPositiveOf({ steam_reviews: { positive_pct: 91, total: 400 } }), 91);
  assertEquals(steamPositiveOf({}), null);
  assertEquals(steamPositiveOf(null), null);
});

Deno.test("Steam türleri katalog adlarına çevrilir, tür olmayanlar atılır", () => {
  assertEquals(steamGenres(["Aksiyon", "Bağımsız Yapımcı", "RYO"]), ["Aksiyon", "Bağımsız", "Rol Yapma"]);
  assertEquals(steamGenres(["Aksiyon", "Oynaması Ücretsiz", "Erken Erişim"]), ["Aksiyon"]);
  assertEquals(steamGenres(["Indie", "Bağımsız Yapımcı"]), ["Bağımsız"]);
  assertEquals(steamGenres([]), []);
});

Deno.test("mağaza sınırını aşan eksikli oyunlar bu turda hiç işlenmez", () => {
  const rows = [
    { id: "a", needs_info: true },
    { id: "b", needs_info: false },
    { id: "c", needs_info: true },
    { id: "d", needs_info: true },
    { id: "e", needs_info: false },
  ];
  assertEquals(pickSteamBatch(rows, 2).map((r) => r.id), ["a", "b", "c", "e"]);
  assertEquals(pickSteamBatch(rows, 0).map((r) => r.id), ["b", "e"]);
});
