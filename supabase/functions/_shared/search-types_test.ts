import { assert, assertEquals } from "jsr:@std/assert@1";

import { matchesTypes, parseSearchTypes, tmdbKind, wantsAny } from "./search-types.ts";

Deno.test("tür verilmezse ya da tanınmazsa hepsi aranır", () => {
  for (const x of [undefined, null, "movie", [], ["x", 3]]) assertEquals(parseSearchTypes(x), null);
  assert(wantsAny(null, "game"));
});

Deno.test("verilen türlerin dışındaki kaynaklar çağrılmaz", () => {
  const types = parseSearchTypes(["movie", "tv", "bozuk"]);
  assertEquals([...types!], ["movie", "tv"]);
  assert(wantsAny(types, "movie", "tv", "anime"));
  assert(!wantsAny(types, "game"));
});

Deno.test("tek başına film ya da dizi kendi ucunda aranır", () => {
  assertEquals(tmdbKind(null), "multi");
  assertEquals(tmdbKind(new Set(["movie"])), "movie");
  assertEquals(tmdbKind(new Set(["tv", "book"])), "tv");
  assertEquals(tmdbKind(new Set(["movie", "tv"])), "multi");
  assertEquals(tmdbKind(new Set(["movie", "anime"])), "multi");
});

Deno.test("film arayan anime filmlerini, dizi arayan anime dizilerini de görür", () => {
  const film = { type: "anime", metadata: { tmdb_type: "movie" } };
  const series = { type: "anime", metadata: { tmdb_type: "tv" } };
  assert(matchesTypes(new Set(["movie"]), film));
  assert(!matchesTypes(new Set(["movie"]), series));
  assert(!matchesTypes(new Set(["tv"]), film));
  assert(matchesTypes(new Set(["tv"]), series));
  assert(!matchesTypes(new Set(["tv"]), { type: "anime", metadata: {} }));
  assert(matchesTypes(new Set(["anime"]), film) && matchesTypes(new Set(["anime"]), series));
});
