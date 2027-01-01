import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanMomoLine } from "./momo-line.ts";
import seed from "./momo-seed.json" with { type: "json" };
import { readyLines, seedLines, titleKey } from "./momo-seed.ts";

Deno.test("hazır cümleler: hepsi gösterilebilir, eser içinde tekrar yok, iki dilde eşit sayıda", () => {
  for (const w of [...seed.works, seed.calm]) {
    assertEquals(w.tr.length, w.en.length);
    assert(w.tr.length >= 3);
    for (const lines of [w.tr, w.en]) {
      assertEquals(new Set(lines).size, lines.length);
      for (const line of lines) assertEquals(cleanMomoLine(line), line);
    }
  }
});

Deno.test("sezon cümleleri: her sezonda iki tane, gösterilebilir, hiçbir cümle iki kez yazılmamış", () => {
  const all: string[] = [...seed.works.flatMap((w) => [...w.tr, ...w.en]), ...seed.calm.tr, ...seed.calm.en];
  const before = new Set(all).size;
  const added: string[] = [];
  type Seasons = Record<string, { tr: string[]; en: string[] }>;
  const withSeasons = seed.works as { type: string; titles: string[]; seasons?: Seasons }[];
  for (const w of withSeasons) if (w.type === "tv") assert(w.seasons, w.titles[0]);
  const lists: Seasons[] = [seed.seasons, seed.calm.seasons, ...withSeasons.map((w) => w.seasons ?? {})];
  for (const seasons of lists)
    for (const s of Object.values(seasons)) {
      assertEquals([s.tr.length, s.en.length], [2, 2]);
      for (const line of [...s.tr, ...s.en]) assertEquals(cleanMomoLine(line), line);
      added.push(...s.tr, ...s.en);
    }
  assertEquals(new Set([...all, ...added]).size, before + added.length);
});

Deno.test(
  "her sezon sonu kendi ikilisini alır; yazılmamış sezon ortak listeden, başlama ve bitirme genel listeden",
  () => {
    const of = (type: string, title: string, kind: string, season = 0) =>
      readyLines({ type, title }, "tr", { kind, season })!;
    const five = [1, 2, 3, 4, 5].flatMap((s) => of("tv", "Breaking Bad", "progress", s));
    assertEquals(new Set(five).size, 10);
    assertEquals(of("tv", "Breaking Bad", "completed"), seedLines({ type: "tv", title: "Breaking Bad" }, "tr"));
    assertEquals(of("tv", "Breaking Bad", "progress", 6), seed.seasons["6"].tr);
    assertEquals(of("tv", "The Simpsons", "progress", 13), seed.seasons["1"].tr);
    assertEquals(of("tv", "Chernobyl", "progress", 1), seed.calm.seasons["1"].tr);
    assertEquals(of("tv", "Chernobyl", "completed"), seed.calm.tr);
    // Animede her sezon ayrı eser.
    const anime = seed.works.find((w) => w.type === "anime" && w.titles.includes("Jujutsu Kaisen"))!;
    const own = (anime as unknown as { seasons: typeof seed.seasons }).seasons["2"].tr;
    assertEquals(of("anime", "Jujutsu Kaisen 2nd Season", "completed"), own);
    assertEquals(of("anime", "Jujutsu Kaisen Season 2", "progress", 1), own);
    assertEquals(of("anime", "Jujutsu Kaisen 2nd Season", "in_progress"), anime.tr);
    assertEquals(of("anime", "Jujutsu Kaisen", "completed"), anime.tr);
    assertEquals(readyLines({ type: "tv", title: "Bilinmeyen Dizi" }, "tr", { kind: "progress", season: 1 }), null);
  },
);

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

Deno.test("devam eseri ve yeni sezon serinin cümlesini alır; kendi kaydı olan almaz; anime ile manga ortak", () => {
  const of = (type: string, title: string) => seedLines({ type, title }, "tr");
  for (const [type, series, next] of [
    ["movie", "Toy Story", "Toy Story 5"],
    ["movie", "Örümcek-Adam", "Örümcek-Adam: Yepyeni Bir Gün"],
    ["anime", "Jujutsu Kaisen", "Jujutsu Kaisen Season 2"],
    ["anime", "Frieren", "Sousou no Frieren 2nd Season"],
    ["manga", "One Piece", "One Piece"],
    ["game", "EA SPORTS FC 27", "EA SPORTS FC 28"],
  ]) {
    assert(of(type, next), next);
    assertEquals(of(type, next), type === "manga" ? of("anime", series) : of(type, series));
  }
  assertEquals(of("game", "The Last of Us Part II"), seed.calm.tr);
  assertEquals(of("book", "1984"), of("book", "Nineteen Eighty-Four"));
  assertEquals(of("movie", "1917"), seed.calm.tr);
});

Deno.test("hüzünlü eser türüne bakılmadan sakin cümle alır; şakalı listede aynı ad yok", () => {
  assertEquals(seedLines({ type: "movie", title: "Schindler's List" }, "tr"), seed.calm.tr);
  assertEquals(seedLines({ type: "book", title: "Kürk Mantolu Madonna" }, "en"), seed.calm.en);
  const calm = new Set(seed.calm.titles.map(titleKey));
  for (const w of seed.works) for (const t of w.titles) assert(titleKey(t) && !calm.has(titleKey(t)), t);
});
