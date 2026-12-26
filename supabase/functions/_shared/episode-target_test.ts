import { assertEquals } from "jsr:@std/assert@1";
import { parseEpisodeTarget } from "./episode-target.ts";

const mediaId = "00000000-0000-4000-8000-000000000001";

Deno.test("bölüm hedefi: geçerli içerik, sezon ve bölüm", () => {
  assertEquals(parseEpisodeTarget({ mediaId, season: 2, episode: 5 }), { media_id: mediaId, season: 2, episode: 5 });
});

Deno.test("bölüm hedefi: eksik ya da aralık dışı değer reddedilir", () => {
  for (const bad of [
    null,
    "x",
    {},
    { mediaId, season: 0, episode: 1 },
    { mediaId, season: 1, episode: 5001 },
    { mediaId, season: 1.5, episode: 1 },
    { mediaId, season: "1", episode: 1 },
    { mediaId: "x", season: 1, episode: 1 },
  ])
    assertEquals(parseEpisodeTarget(bad), null);
});
