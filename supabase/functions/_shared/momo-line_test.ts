import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import {
  cleanMomoLine,
  MAX_LINE,
  MOMO_SYSTEM,
  type MomoKind,
  momoPrompt,
  parseMomoAsk,
  pickLine,
} from "./momo-line.ts";

const id = "10000000-0000-4000-8000-000000000001";

Deno.test("istek: tanınmayan durum ve kimlik reddedilir; sezon yalnızca ilerlemede", () => {
  assertEquals(parseMomoAsk({ mediaId: id, kind: "progress", season: 3, said: ["Bir.", 5] }), {
    mediaId: id,
    kind: "progress",
    season: 3,
    said: ["Bir."],
  });
  for (const season of ["x", -1, 201, 1.5])
    assertEquals(parseMomoAsk({ mediaId: id, kind: "progress", season })?.season, 0);
  assertEquals(parseMomoAsk({ mediaId: id, kind: "completed", season: 3 })?.season, 0);
  for (const bad of [null, {}, { mediaId: id, kind: "dropped" }, { mediaId: "1", kind: "planned" }])
    assertEquals(parseMomoAsk(bad), null);
});

Deno.test("modele yalnızca eser, sezon ve ne yapıldığı gider; ad tek satıra iner", () => {
  const p = momoPrompt({ kind: "progress", season: 2 }, { title: "Tuzlu\nRüzgâr", type: "tv", genres: ["Dram"] });
  assertEquals(p, "ESER ADI: Tuzlu Rüzgâr\nTÜR: tv\nTARZ: Dram\nKULLANICI: 2. sezonu bitirdi");
  assert(
    momoPrompt({ kind: "completed", season: 0 }, { title: "A", type: "tv" }, ["Bir.", "İki."]).endsWith(
      "KULLANICI: bitirdi\nYAZILMIŞ CÜMLELER:\n- Bir.\n- İki.",
    ),
  );
});

Deno.test("cümle: tırnak soyulur; boş, uzun, çok satırlı ve bağlantılı olan gösterilmez", () => {
  assertEquals(cleanMomoLine(' "Battaniye hazır." '), "Battaniye hazır.");
  for (const bad of [null, undefined, " ", "a".repeat(MAX_LINE + 1), "bir\niki", "bak https://x.y", "@biri gel"])
    assertEquals(cleanMomoLine(bad), null);
});

Deno.test("saklanan cümle: her işlemde başkası gelir; duyulan atlanır, hepsi duyulduysa en eskisi gelir", () => {
  const lines = ["a", "b", "c", "d"];
  const pick = (kind: MomoKind, said: string[] = []) => pickLine(lines, id, { kind, said });
  assertEquals(
    new Set((["planned", "in_progress", "progress", "completed"] as const).map((k) => pick(k).line)).size,
    4,
  );
  const first = pick("planned").line!;
  assertNotEquals(pick("planned", [first]).line, first);
  assertEquals(pick("planned", [first]).fresh, true);
  assertEquals(pick("planned", ["c", "a", "d", "b"]), { line: "c", fresh: false });
  assertEquals(pickLine([], id, { kind: "planned", said: [] }), { line: null, fresh: false });
});

Deno.test("yönerge: iki dilde de kelime sınırı, sürpriz ve acı konu kuralı var; örnekler sınıra uyar", () => {
  assert(MOMO_SYSTEM.tr.includes("EN FAZLA 10 KELİME") && MOMO_SYSTEM.tr.includes("SPOILER YASAK"));
  assert(MOMO_SYSTEM.en.includes("Always write in English") && MOMO_SYSTEM.en.includes("NO SPOILERS"));
  for (const system of Object.values(MOMO_SYSTEM)) {
    assert(system.includes('"painful"'));
    assert(system.includes(`${MAX_LINE} `));
    const samples = system.split("\n").flatMap((row) => row.split(" → ").slice(1));
    assertEquals(samples.length, 6);
    for (const sample of samples) assertEquals(cleanMomoLine(sample), sample);
  }
});
