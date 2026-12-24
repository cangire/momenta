import { assertEquals } from "jsr:@std/assert@1";

import { alternate, spreadByGenre } from "./genre-picks.ts";

const row = (id: string, genres: string[], poster_url: string | null = "p") => ({ id, genres, poster_url });

Deno.test("spreadByGenre: türler sırayla, yinelenmeden", () => {
  const rows = [row("a", ["Aksiyon"]), row("b", ["Aksiyon", "Korku"]), row("c", ["Aksiyon"]), row("d", ["Korku"])];
  assertEquals(
    spreadByGenre(rows, ["Aksiyon", "Korku"], 4).map((x) => `${x.row.id}:${x.genre}`),
    ["a:Aksiyon", "b:Korku", "c:Aksiyon", "d:Korku"],
  );
  assertEquals(spreadByGenre(rows, ["Aksiyon", "Korku"], 3).length, 3);
  assertEquals(spreadByGenre(rows, [], 3), []);
});

Deno.test("spreadByGenre: yetişkin ve görselsiz içerik gelmez", () => {
  const rows = [row("a", ["Romantik", "Erotik"]), row("b", ["Romantik"], null), row("c", ["Romantik"])];
  assertEquals(spreadByGenre(rows, ["Romantik"], 5).map((x) => x.row.id), ["c"]);
});

Deno.test("alternate: sırayla karıştırır, yineleneni atar, sınırı aşmaz", () => {
  const ids = (l: string[]) => l.map((id) => ({ id }));
  assertEquals(alternate(ids(["a", "b"]), ids(["b", "c", "d"]), 10), ids(["a", "c", "b", "d"]));
  assertEquals(alternate([], ids(["a", "b"]), 1), ids(["a"]));
});
