import { assertEquals } from "jsr:@std/assert@1";
import { formatMoney as sharedFormatMoney } from "../../../packages/shared/src/index.ts";
import { apostropheOnlyMatch, formatMoney, nameMatchScore, normalize, titleMatchScore, wordOverlap } from "./text.ts";

Deno.test("normalize: küçük harf, aksan ve noktalama yok (Türkçe İ / ı)", () => {
  assertEquals(normalize("  Amélie: İSTANBUL'da Bir Gün!  "), "amelie istanbul da bir gun");
  // Noktasız ı ayrı bir harftir, i olmaz (ş → s gibi aksan atılmaz).
  assertEquals(normalize("IŞIK"), "ısık");
});

Deno.test("titleMatchScore: tam > başlangıç > içerir > yok", () => {
  assertEquals(titleMatchScore(["Dune"], "dune"), 2);
  assertEquals(titleMatchScore(["Dune: Part Two"], "dune"), 1.5);
  assertEquals(titleMatchScore(["The Dune Saga"], "dune"), 0.5);
  assertEquals(titleMatchScore(["Arrival", null], "dune"), 0);
  assertEquals(titleMatchScore([null, "Dune"], "Dune"), 2);
});

Deno.test("nameMatchScore: her kelime addaki bir kelimenin başı", () => {
  assertEquals(nameMatchScore("Christopher Nolan", "christopher nolan"), 2);
  assertEquals(nameMatchScore("Christopher Nolan", "nolan"), 1);
  assertEquals(nameMatchScore("Christopher Nolan", "chris nol"), 1);
  assertEquals(nameMatchScore("Christopher Nolan", "olan"), 0);
  assertEquals(nameMatchScore("Christopher Nolan", "  "), 0);
});

Deno.test("wordOverlap: sorgu kelimelerinin başlıktaki oranı (tek harfler sayılmaz)", () => {
  assertEquals(wordOverlap("Deep learning for vision", "deep vision x"), 1);
  assertEquals(wordOverlap("Deep learning", "deep vision"), 0.5);
  assertEquals(wordOverlap("Deep learning", "a"), 0);
});

Deno.test("formatMoney: paylaşılan paketle aynı sonuç", () => {
  for (const [c, cur] of [
    [114122, "TRY"],
    [2999, "USD"],
    [500, "EUR"],
    [1000, "GBP"],
    [1000, null],
  ] as const) {
    assertEquals(formatMoney(c, cur), sharedFormatMoney(c, cur));
  }
});

Deno.test("apostropheOnlyMatch: kesme işareti silinince oluşan eşleşme yanlış sayılır", () => {
  assertEquals(apostropheOnlyMatch(["Anatomy of a Fall", "Anatomie d'une chute"], "dune"), true);
  assertEquals(apostropheOnlyMatch(["L’amour"], "lamour"), true);
  // Gerçek eşleşme, kesme işaretsiz başlık ya da kısa sorgu: false.
  assertEquals(apostropheOnlyMatch(["Dune", "Dune: Part Two"], "dune"), false);
  assertEquals(apostropheOnlyMatch(["Ocean's Eleven"], "ocean's eleven"), false);
  assertEquals(apostropheOnlyMatch(["Spirited Away", "千と千尋の神隠し"], "ruhların kaçışı"), false);
  assertEquals(apostropheOnlyMatch(["L'avare"], "la"), false);
});
