import { assertEquals } from "jsr:@std/assert@1";
import { followedFirst, mixExtras, pickShorts, spreadByTitle, unflagged, weaveLanes } from "./reels-order.ts";

const r = (mediaId: string, kind: string) => ({ mediaId, kind });
const ids = (l: { mediaId: string; kind: string }[]) => l.map((x) => `${x.mediaId}:${x.kind}`);

Deno.test("spreadByTitle: yapım başına en fazla 2 video, ilk gelen (fragman) kalır", () => {
  const out = spreadByTitle([r("A", "trailer"), r("A", "clip"), r("A", "clip2"), r("A", "scene")], 6, 2);
  assertEquals(ids(out), ["A:trailer", "A:clip"]);
});

Deno.test("spreadByTitle: aynı yapımın videoları arasında en az `gap` öğe", () => {
  // Canlıdaki sıra: Jumanji 1. ve 3. sırada (aradaki tek öğe).
  const list = [
    r("S", "trailer"),
    r("J", "trailer"),
    r("G", "clip"),
    r("J", "clip"),
    r("B", "card"),
    r("C", "clip"),
    r("W", "trailer"),
    r("H", "trailer"),
    r("Y", "clip"),
    r("K", "card"),
    r("L", "trailer"),
    r("M", "trailer"),
  ];
  const out = spreadByTitle(list, 6, 2);
  assertEquals(out.length, list.length);
  const at = (id: string) => out.flatMap((x, i) => (x.mediaId === id ? [i] : []));
  const [j1, j2] = at("J");
  assertEquals(j2 - j1 > 6, true);
  // Diğerlerinin sırası korunur.
  assertEquals(ids(out).slice(0, 3), ["S:trailer", "J:trailer", "G:clip"]);
});

Deno.test("spreadByTitle: uygun öğe kalmazsa sona eklenir (video kaybolmaz)", () => {
  const out = spreadByTitle([r("A", "trailer"), r("A", "clip"), r("B", "trailer")], 6, 2);
  assertEquals(ids(out), ["A:trailer", "B:trailer", "A:clip"]);
});

Deno.test("pickShorts: sayfa başına yapım, yapım başına en fazla 2 dikey sahne; more", () => {
  const row = (id: string, flags: (boolean | undefined)[]) => ({
    id,
    vids: flags.map((vertical, i) => ({ key: `${id}${i}`, name: `${id} ${i}`, vertical })),
  });
  const rows = [row("a", [true, false, true, true]), row("b", [false]), row("c", [true]), row("d", [true])];
  const p0 = pickShorts(rows, 0, 1, 3);
  assertEquals(p0.picks.map((p) => p.vid.key), ["a0", "a2", "c0"]);
  assertEquals(p0.more, true);
  const p1 = pickShorts(rows, 1, 1, 3);
  assertEquals(p1.picks.map((p) => p.vid.key), ["d0"]);
  assertEquals(p1.more, false);
  assertEquals(unflagged(row("e", [true, undefined, false]).vids).map((v) => v.key), ["e1"]);
});

Deno.test("weaveLanes: sana özel iki kat sık, biri bitince diğerleri sürer", () => {
  const out = weaveLanes([["f1", "f2", "f3", "f4", "f5"], ["u1"], ["p1", "p2"]], [2, 1, 1]);
  assertEquals(out, ["f1", "f2", "u1", "p1", "f3", "f4", "p2", "f5"]);
});

Deno.test("followedFirst: takip edilen üreticinin eseri öne geçer, sıra korunur", () => {
  const c = (id: string, ownerId: string) => ({ id, ownerId });
  const out = followedFirst([c("a", "x"), c("b", "y"), c("c", "x"), c("d", "z")], new Set(["y", "z"]));
  assertEquals(out.map((o) => o.id), ["b", "d", "a", "c"]);
});

Deno.test("mixExtras: ilk eser ilk videodan hemen sonra, sonra her 3 videoda bir", () => {
  const out = mixExtras(["v1", "v2", "v3", "v4", "v5", "v6", "v7"], ["e1", "e2", "e3"], 1, 3, 60);
  assertEquals(out, ["v1", "e1", "v2", "v3", "v4", "e2", "v5", "v6", "v7", "e3"]);
});

Deno.test("mixExtras: video yoksa kartlar yine gelir; üst sınır uygulanır", () => {
  assertEquals(mixExtras([], ["e1", "e2"], 1, 3, 60), ["e1", "e2"]);
  assertEquals(mixExtras(["v1", "v2", "v3", "v4"], ["e1"], 1, 3, 3), ["v1", "e1", "v2"]);
});
