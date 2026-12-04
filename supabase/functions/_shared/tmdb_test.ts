import { assertEquals } from "jsr:@std/assert@1";
import { isLatin, pickTitles, trailerVariant } from "./tmdb.ts";

Deno.test("isLatin: Latin alfabesi / rakam / noktalama", () => {
  assertEquals(isLatin("Hunter x Hunter: 2011"), true);
  assertEquals(isLatin("Amélie"), true);
  assertEquals(isLatin("進撃の巨人"), false);
  assertEquals(isLatin("Брат"), false);
});

Deno.test("pickTitles: Latin orijinal ad önde, yerel ad altta; değilse yerel ad", () => {
  assertEquals(pickTitles("Başlangıç", "Inception"), { title: "Inception", subtitle: "Başlangıç" });
  assertEquals(pickTitles("Inception", "Inception"), { title: "Inception", subtitle: null });
  assertEquals(pickTitles("Titan'a Saldırı", "進撃の巨人"), { title: "Titan'a Saldırı", subtitle: "進撃の巨人" });
  assertEquals(pickTitles("Yerel", null), { title: "Yerel", subtitle: null });
});

Deno.test("trailerVariant: dublaj / altyazı", () => {
  assertEquals(trailerVariant("Dublajlı Fragman"), "dub");
  assertEquals(trailerVariant("Türkçe Alt Yazılı Resmi Fragman"), "sub");
  assertEquals(trailerVariant("Türkçe Altyazılı"), "sub");
  assertEquals(trailerVariant("Official Trailer"), null);
  assertEquals(trailerVariant(undefined), null);
});
