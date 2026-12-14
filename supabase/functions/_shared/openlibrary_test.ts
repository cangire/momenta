import { assertEquals } from "jsr:@std/assert@1";
import { parsePublishDate, parseWorkEnrichment } from "./openlibrary.ts";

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

Deno.test("gece işi: eser konularından tür ve puan", () => {
  assertEquals(
    parseWorkEnrichment(
      { subjects: ["Fiction, psychological", "Psychological thrillers", "Mothers and daughters"] },
      { summary: { average: 4.2, count: 31 } },
    ),
    { genres: ["Gerilim", "Roman"], voteAverage: 8.4, voteCount: 31 },
  );
});

Deno.test("gece işi: konusuz ve puansız eser boş döner", () => {
  assertEquals(parseWorkEnrichment({}, null), { genres: [], voteAverage: null, voteCount: 0 });
  assertEquals(parseWorkEnrichment({ subjects: [] }, { summary: { average: 4, count: 0 } }).voteAverage, null);
});
