import { assertEquals } from "jsr:@std/assert@1";
import { pickShorts, spreadByTitle, unflagged } from "./reels-order.ts";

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
