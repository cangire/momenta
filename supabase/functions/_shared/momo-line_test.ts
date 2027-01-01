import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";
import { cleanMomoLine, MAX_LINE, MOMO_SYSTEM, momoPrompt, parseMomoAsk, pickLine } from "./momo-line.ts";

const id = "10000000-0000-4000-8000-000000000001";

Deno.test("istek: tanınmayan durum ve kimlik reddedilir, bölüm yalnızca artı tam sayı", () => {
  assertEquals(parseMomoAsk({ mediaId: id, kind: "progress", episode: 3 }), {
    mediaId: id,
    kind: "progress",
    episode: 3,
  });
  assertEquals(parseMomoAsk({ mediaId: id, kind: "planned", episode: "x" })?.episode, null);
  assertEquals(parseMomoAsk({ mediaId: id, kind: "progress", episode: -1 })?.episode, null);
  for (const bad of [null, {}, { mediaId: id, kind: "dropped" }, { mediaId: "1", kind: "planned" }])
    assertEquals(parseMomoAsk(bad), null);
});

Deno.test("modele yalnızca eser ve ne yapıldığı gider, bölüm gitmez; ad tek satıra iner", () => {
  const p = momoPrompt(
    { mediaId: id, kind: "progress", episode: 3 },
    { title: "Tuzlu\nRüzgâr", type: "tv", genres: ["Dram"] },
  );
  assertEquals(p, "ESER ADI: Tuzlu Rüzgâr\nTÜR: tv\nTARZ: Dram\nKULLANICI: ilerletti");
  assertFalse(p.includes(id));
  assert(
    momoPrompt({ mediaId: id, kind: "completed", episode: 8 }, { title: "A", type: "tv" }).endsWith(
      "KULLANICI: bitirdi",
    ),
  );
  assert(
    momoPrompt({ mediaId: id, kind: "completed", episode: null }, { title: "A", type: "tv" }, [
      "Bir.",
      "İki.",
    ]).endsWith("KULLANICI: bitirdi\nYAZILMIŞ CÜMLELER:\n- Bir.\n- İki."),
  );
});

Deno.test("cümle: tırnak soyulur; boş, uzun, çok satırlı ve bağlantılı olan gösterilmez", () => {
  assertEquals(cleanMomoLine(' "Battaniye hazır." '), "Battaniye hazır.");
  for (const bad of [null, undefined, " ", "a".repeat(MAX_LINE + 1), "bir\niki", "bak https://x.y", "@biri gel"])
    assertEquals(cleanMomoLine(bad), null);
});

Deno.test("saklanan cümle: art arda bölümde ve ertesi gün aynısı gelmez, hepsi sırayla çıkar", () => {
  const lines = ["a", "b", "c"];
  const day = 86_400_000;
  assertEquals(pickLine([], id, { kind: "progress", episode: 1 }), null);
  assertEquals(new Set([4, 5, 6].map((e) => pickLine(lines, id, { kind: "progress", episode: e }))).size, 3);
  const done = { kind: "completed", episode: null } as const;
  assertEquals(new Set([0, 1, 2].map((d) => pickLine(lines, id, done, d * day))).size, 3);
  const sameDay = (["planned", "in_progress", "completed"] as const).map((kind) =>
    pickLine([...lines, "d"], id, { kind, episode: null }, day),
  );
  assertEquals(new Set(sameDay).size, 3);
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
