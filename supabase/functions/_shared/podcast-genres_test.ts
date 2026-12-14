import { assertEquals } from "jsr:@std/assert@1";
import { PODCAST_GENRES, PODCAST_GENRE_ALIASES, podcastGenres } from "./podcast-genres.ts";

Deno.test("id'ler mağaza dilinden bağımsız Türkçe ad verir", () => {
  // Almanya mağazası: ad'lar Almanca, id'ler aynı.
  assertEquals(podcastGenres(["1482", "26", "1301", "1502"], ["Bücher", "Podcasts", "Kunst", "Freizeit"]), [
    "Kitaplar",
    "Sanat",
    "Hobi",
  ]);
});

Deno.test("id yoksa İngilizce / Almanca ad Türkçeye çevrilir, bilinmeyen kalır", () => {
  assertEquals(podcastGenres(undefined, ["Podcasts", "Nachrichten", "Language Learning", "Bilinmez"]), [
    "Haber",
    "Dil Öğrenimi",
    "Bilinmez",
  ]);
});

Deno.test("tekrarlar atılır, en fazla 3", () => {
  assertEquals(podcastGenres(["1489", "1489", "1310", "1303", "1318"], []), ["Haber", "Müzik", "Komedi"]);
  assertEquals(podcastGenres([], []), []);
});

Deno.test("110 kategorinin hepsinin Türkçe ve İngilizce adı var; takma adlar Türkçeye çıkar", () => {
  assertEquals(Object.keys(PODCAST_GENRES).length, 110);
  const tr = new Set(Object.values(PODCAST_GENRES).map((g) => g.tr));
  for (const g of Object.values(PODCAST_GENRES)) assertEquals(!!g.tr && !!g.en, true);
  for (const t of Object.values(PODCAST_GENRE_ALIASES)) assertEquals(tr.has(t), true);
});

Deno.test("id'siz \"Football\" futbol sayılır (TR / DE mağazası)", () => {
  assertEquals(podcastGenres(undefined, ["Football", "American Football"]), ["Futbol", "Amerikan Futbolu"]);
});
