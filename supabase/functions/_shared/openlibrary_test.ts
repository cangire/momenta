import { assertEquals } from "jsr:@std/assert@1";
import { parsePublishDate } from "./openlibrary.ts";

Deno.test("parsePublishDate: ISO ve eğik çizgili", () => {
  assertEquals(parsePublishDate("2027-03-05"), "2027-03-05");
  assertEquals(parsePublishDate("2027/3/5"), "2027-03-05");
});

Deno.test("parsePublishDate: İngilizce ay adı", () => {
  assertEquals(parsePublishDate("Mar 05, 2027"), "2027-03-05");
  assertEquals(parsePublishDate("September 9 2026"), "2026-09-09");
});

Deno.test("parsePublishDate: gün yoksa null", () => {
  assertEquals(parsePublishDate("2027"), null);
  assertEquals(parsePublishDate("March 2027"), null);
  assertEquals(parsePublishDate("sometime"), null);
});
