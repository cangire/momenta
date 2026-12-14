import { assertEquals } from "jsr:@std/assert@1";
import {
  compactLanguages,
  getWorkLanguages,
  isOffLanguage,
  isOffLanguageItem,
  parsePublishDate,
  parseWorkEnrichment,
  searchOpenLibrary,
} from "./openlibrary.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

Deno.test("parsePublishDate: ISO ve eğik çizgili", () => {
  assertEquals(parsePublishDate("2027-03-05"), "2027-03-05");
  assertEquals(parsePublishDate("2027/3/5"), "2027-03-05");
});

Deno.test("parsePublishDate: İngilizce ay adı", () => {
  assertEquals(parsePublishDate("Mar 05, 2027"), "2027-03-05");
  assertEquals(parsePublishDate("September 9 2026"), "2026-09-09");
});

Deno.test("parsePublishDate: gün yoksa null", () => {
  assertEquals(parsePublishDate("2027"), null);
  assertEquals(parsePublishDate("March 2027"), null);
  assertEquals(parsePublishDate("sometime"), null);
});

Deno.test("gece işi: eser konularından tür ve puan", () => {
  assertEquals(
    parseWorkEnrichment(
      { subjects: ["Fiction, psychological", "Psychological thrillers", "Mothers and daughters"] },
      { summary: { average: 4.2, count: 31 } },
    ),
    { genres: ["Gerilim", "Roman"], voteAverage: 8.4, voteCount: 31 },
  );
});

Deno.test("gece işi: konusuz ve puansız eser boş döner", () => {
  assertEquals(parseWorkEnrichment({}, null), { genres: [], voteAverage: null, voteCount: 0 });
  assertEquals(parseWorkEnrichment({ subjects: [] }, { summary: { average: 4, count: 0 } }).voteAverage, null);
});

// Canlı aramadan (2026-12-14) alınmış kayıtlar.
const doc = (
  title: string,
  language: string[] | undefined,
  edition_count = 1,
  ratings_count = 0,
  author = "Yazar Adı",
) => ({
  key: `/works/${title.replace(/\W/g, "")}W`,
  title,
  author_name: [author],
  language,
  edition_count,
  ratings_count,
});

Deno.test("isOffLanguage: Türkçe ya da İngilizce baskısı olmayan az bilinen kitap çıkar", () => {
  assertEquals(isOffLanguage(doc("Ekonomi pariwisata", ["ind"], 2, 10), "ekonomi"), true);
  assertEquals(isOffLanguage(doc("Fútbol Sala", ["spa"]), "futbol"), true);
  // Türkçe baskısı var ya da dili bilinmiyor: kalır.
  assertEquals(isOffLanguage(doc("Makro Ekonomi", ["tur"]), "ekonomi"), false);
  assertEquals(isOffLanguage(doc("Suc ve Ceza", undefined, 3, 1), "suç ve ceza"), false);
  // Çok bilinen eser dili ne olursa olsun kalır.
  assertEquals(isOffLanguage(doc("Ostatnie Życzenie", ["pol"], 40, 66), "the witcher"), false);
});

Deno.test("isOffLanguage: Türkçe harfli aramada harf farkıyla eşleşen yabancı kitap çıkar", () => {
  assertEquals(isOffLanguage(doc("Go Ask Alice", ["eng", "spa", "fre"], 41, 58), "aşk"), true);
  assertEquals(isOffLanguage(doc("Savas' Defiant Mistress", ["eng"], 3, 2), "savaş"), true);
  // Harfiyle geçiyor (başlıkta ya da yazarda) ya da Türkçe baskısı var: kalır.
  assertEquals(isOffLanguage(doc("Savaş ve Barış", ["eng"], 3, 0), "savaş"), false);
  assertEquals(isOffLanguage(doc("Ugly Love", ["por", "eng", "tur"], 14, 186), "aşk"), false);
  assertEquals(isOffLanguage(doc("Snow", ["eng"], 30, 6, "Orhan Pamuk"), "orhan pamuk"), false);
  assertEquals(isOffLanguage(doc("The Bastard of Istanbul", ["eng"], 20, 6, "Elif Şafak"), "elif şafak"), false);
});

Deno.test("searchOpenLibrary: yabancı ve harf farkıyla eşleşen sonuçlar elenir", async () => {
  const stub = stubFetch(() => ({
    docs: [
      doc("Makro Ekonomi", ["tur"], 1, 5),
      doc("Pengantar ilmu ekonomi", ["ind"], 1, 3),
      doc("Ekonomi pariwisata", ["ind"], 2, 10),
      doc("Mikro Ekonomi", undefined, 1, 2),
    ],
  }));
  try {
    const titles = (await searchOpenLibrary("ekonomi")).map((b) => b.item.title).sort();
    assertEquals(titles, ["Makro Ekonomi", "Mikro Ekonomi"]);
    assertEquals(stub.calls[0].url.searchParams.get("fields")?.includes("language"), true);
    // Dil ve baskı sayısı katalog kaydına da yazılır (yedek aramadaki filtre için).
    const [first] = await searchOpenLibrary("makro ekonomi");
    assertEquals(first.item.metadata.languages, ["tur"]);
    assertEquals(first.item.metadata.edition_count, 1);
  } finally {
    stub.restore();
  }
});

Deno.test("compactLanguages: Türkçe ve İngilizce öne, en fazla 12", () => {
  assertEquals(compactLanguages(["ger", "fre", "eng", "tur"]), ["eng", "tur", "ger", "fre"]);
  assertEquals(compactLanguages(undefined), []);
  assertEquals(compactLanguages(Array.from({ length: 20 }, (_, i) => `l${i}`)).length, 12);
});

Deno.test("isOffLanguageItem: katalog kaydında aynı kural, dil bilgisi yoksa kalır", () => {
  const item = (title: string, metadata: Record<string, unknown>) => ({ title, metadata });
  assertEquals(isOffLanguageItem(item("Ekonomi publik", { languages: ["ind"], vote_count: 5 }), "ekonomi"), true);
  assertEquals(isOffLanguageItem(item("Go Ask Alice", { languages: ["eng"], edition_count: 41 }), "aşk"), true);
  assertEquals(isOffLanguageItem(item("Ekonomi publik", {}), "ekonomi"), false);
  assertEquals(isOffLanguageItem(item("Ekonomi", { languages: [] }), "ekonomi"), false);
  assertEquals(
    isOffLanguageItem(item("Savaş ve Barış", { languages: ["eng"], authors: ["Lev Tolstoy"] }), "savaş"),
    false,
  );
});

Deno.test("getWorkLanguages: tek istekte toplu sorgu, geçersiz kimlik atlanır", async () => {
  const stub = stubFetch(() => ({
    docs: [{ key: "/works/OL1W", language: ["ger", "tur"], edition_count: 900 }, { key: "/works/OL2W" }],
  }));
  try {
    const out = await getWorkLanguages(["OL1W", "OL2W", "kötü"]);
    assertEquals(out.get("OL1W"), { languages: ["tur", "ger"], editions: 900 });
    assertEquals(out.get("OL2W"), { languages: [], editions: 0 });
    assertEquals(stub.calls.length, 1);
    assertEquals(stub.calls[0].url.searchParams.get("q"), 'key:("/works/OL1W" OR "/works/OL2W")');
    assertEquals((await getWorkLanguages(["kötü"])).size, 0);
    assertEquals(stub.calls.length, 1);
  } finally {
    stub.restore();
  }
});
