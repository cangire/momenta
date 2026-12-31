import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";
import { cleanMomoLine, momoPrompt, MAX_LINE, parseMomoAsk } from "./momo-line.ts";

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

Deno.test("modele yalnızca eser ve ne yapıldığı gider; ad tek satıra iner", () => {
  const p = momoPrompt(
    { mediaId: id, kind: "progress", episode: 3 },
    { title: "Tuzlu\nRüzgâr", type: "tv", genres: ["Dram"] },
  );
  assertEquals(p, "ESER ADI: Tuzlu Rüzgâr\nTÜR: tv\nTARZ: Dram\nKULLANICI: ilerletti (3. bölüm)");
  assertFalse(p.includes(id));
  assert(
    momoPrompt({ mediaId: id, kind: "completed", episode: 8 }, { title: "A", type: "tv" }).endsWith(
      "KULLANICI: bitirdi",
    ),
  );
});

Deno.test("cümle: tırnak soyulur; boş, uzun, çok satırlı ve bağlantılı olan gösterilmez", () => {
  assertEquals(cleanMomoLine(' "Battaniye hazır." '), "Battaniye hazır.");
  for (const bad of [null, undefined, " ", "a".repeat(MAX_LINE + 1), "bir\niki", "bak https://x.y", "@biri gel"])
    assertEquals(cleanMomoLine(bad), null);
});
