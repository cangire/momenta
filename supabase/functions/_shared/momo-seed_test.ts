import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanMomoLine } from "./momo-line.ts";
import seed from "./momo-seed.json" with { type: "json" };
import { seedLines, titleKey } from "./momo-seed.ts";

Deno.test("hazır cümleler: hepsi gösterilebilir, eser içinde tekrar yok, iki dilde eşit sayıda", () => {
  for (const w of [...seed.works, seed.calm]) {
    assertEquals(w.tr.length, w.en.length);
    assert(w.tr.length >= 4);
    for (const lines of [w.tr, w.en]) {
      assertEquals(new Set(lines).size, lines.length);
      for (const line of lines) assertEquals(cleanMomoLine(line), line);
    }
  }
});

Deno.test("hazır cümle adla bulunur: yazım farkı, orijinal ad ve İngilizce ad; tür tutmazsa bulunmaz", () => {
  const tr = seedLines({ type: "movie", title: "Yıldızlararası" }, "tr");
  assert(tr);
  assertEquals(seedLines({ type: "movie", title: "YILDIZLARARASI" }, "tr"), tr);
  assertEquals(seedLines({ type: "movie", title: "X", original_title: "Interstellar" }, "tr"), tr);
  assertEquals(seedLines({ type: "movie", title: "X", metadata: { en: { title: "Interstellar" } } }, "tr"), tr);
  assertEquals(titleKey("Nevermind (Remastered 2011)"), "nevermind");
  assertEquals(seedLines({ type: "podcast", title: "Interstellar" }, "tr"), null);
  assertEquals(seedLines({ type: "movie", title: "Bilinmeyen Bir Film" }, "tr"), null);
  assertEquals(seedLines({ type: "movie", title: "???" }, "tr"), null);
});

Deno.test("hüzünlü eser türüne bakılmadan sakin cümle alır; şakalı listede aynı ad yok", () => {
  assertEquals(seedLines({ type: "movie", title: "Schindler's List" }, "tr"), seed.calm.tr);
  assertEquals(seedLines({ type: "book", title: "Kürk Mantolu Madonna" }, "en"), seed.calm.en);
  const calm = new Set(seed.calm.titles.map(titleKey));
  for (const w of seed.works) for (const t of w.titles) assert(titleKey(t) && !calm.has(titleKey(t)), t);
});
