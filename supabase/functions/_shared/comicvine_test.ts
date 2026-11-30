import { assertEquals } from "jsr:@std/assert@1";
import { comicItem } from "./comicvine.ts";
import { isoDurationMinutes } from "./itunes.ts";

Deno.test("comicItem: Comic Vine serisi katalog kaydına", () => {
  const item = comicItem({
    id: 42722,
    name: "Saga",
    start_year: "2012",
    publisher: { name: "Image" },
    image: { medium_url: "https://comicvine.gamespot.com/a/uploads/scale_medium/saga.jpg" },
    count_of_issues: 66,
    deck: "<p>Space opera</p>",
  });
  assertEquals(item.external_id, "comic:42722");
  assertEquals(item.type, "comic");
  assertEquals(item.year, 2012);
  assertEquals(item.metadata.publisher, "Image");
  assertEquals(item.metadata.issues, 66);
  assertEquals(item.metadata.deck, "Space opera");
});

Deno.test("comicItem: yer tutucu kapak ve geçersiz yıl boş", () => {
  const item = comicItem({
    id: 1,
    name: "X",
    start_year: "????",
    publisher: null,
    image: { medium_url: "https://comicvine.gamespot.com/a/uploads/scale_medium/11122/111222211/6373148-blank.png" },
    count_of_issues: null,
    deck: null,
  });
  assertEquals(item.year, null);
  assertEquals(item.poster_url, null);
});

Deno.test("isoDurationMinutes: Apple Books süreleri", () => {
  assertEquals(isoDurationMinutes("PT21H2M4S"), 1262);
  assertEquals(isoDurationMinutes("PT45M"), 45);
  assertEquals(isoDurationMinutes("P1DT2H"), 1560);
  assertEquals(isoDurationMinutes("garbage"), null);
  assertEquals(isoDurationMinutes(null), null);
});
