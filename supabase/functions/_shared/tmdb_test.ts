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

Deno.test(
  "searchTmdb: yalnızca kesme işaretiyle eşleşen film ('d'une' → 'dune') gerçek eşleşmelerin altında",
  async () => {
    Deno.env.set("TMDB_API_READ_TOKEN", "test");
    const { stubFetch } = await import("./testing/fetch-stub.ts");
    const { searchTmdb } = await import("./tmdb.ts");
    const stub = stubFetch(() => ({
      results: [
        { id: 1, media_type: "movie", title: "Dune: Part Two", original_title: "Dune: Part Two", vote_count: 7000 },
        {
          id: 2,
          media_type: "movie",
          title: "Anatomy of a Fall",
          original_title: "Anatomie d'une chute",
          vote_count: 4500,
        },
        { id: 3, media_type: "movie", title: "Dune", original_title: "Dune", vote_count: 300 },
      ],
    }));
    try {
      const ranked = (await searchTmdb("dune")).sort((a, b) => b.score - a.score).map((r) => r.item.title);
      assertEquals(ranked, ["Dune: Part Two", "Dune", "Anatomie d'une chute"]);
    } finally {
      stub.restore();
    }
  },
);
