import { assertEquals } from "jsr:@std/assert@1";
import { seriesKey } from "./series.ts";

Deno.test("seriesKey: aynı seri aynı anahtar", () => {
  const k = seriesKey("movie", "The Hunger Games");
  assertEquals(seriesKey("movie", "The Hunger Games: Catching Fire"), k);
  assertEquals(seriesKey("movie", "The Hunger Games: Mockingjay - Part 2"), k);
  assertEquals(seriesKey("movie", "The Hunger Games: The Ballad of Songbirds & Snakes"), k);
  assertEquals(seriesKey("anime", "Naruto Shippuuden: Movie 4 - The Lost Tower"), seriesKey("anime", "Naruto Shippuuden"));
  assertEquals(seriesKey("movie", "Toy Story 3"), seriesKey("movie", "Toy Story"));
});

Deno.test("seriesKey: farklı seriler ayrı", () => {
  const a = seriesKey("tv", "Peep Show");
  const b = seriesKey("tv", "The Inbetweeners");
  assertEquals(a === b, false);
  assertEquals(seriesKey("movie", "Dune") === seriesKey("tv", "Dune"), false);
});
