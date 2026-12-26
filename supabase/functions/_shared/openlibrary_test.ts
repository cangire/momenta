import { assertEquals } from "jsr:@std/assert@1";
import {
  cachedBookResult,
  compactLanguages,
  getWorkLanguages,
  improveEditions,
  isComicVolume,
  isJunkBook,
  isOffLanguage,
  isOffLanguageItem,
  localEdition,
  pickFromEditions,
  preferRecentBooks,
  parsePublishDate,
  parseWorkEnrichment,
  searchOpenLibrary,
  matchBooks,
  sameBook,
} from "./openlibrary.ts";
import { stubFetch } from "./testing/fetch-stub.ts";
import { withLang } from "./i18n.ts";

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

const inLang = <T>(l: string, f: () => Promise<T> | T): Promise<T> =>
  withLang(async () => Response.json(await f()))(
    new Request("http://localhost/search", { headers: { "Accept-Language": l } }),
  ).then((r) => r.json());

const ed = (title: string, language: string[], cover_i?: number) => ({
  editions: { docs: [{ title, language, cover_i }] },
});

Deno.test("localEdition: Türkçe arayüzde Türkçe, yoksa İngilizce baskı; İngilizcede yalnızca İngilizce", async () => {
  const hp = { title: "Harry Potter and the Goblet of Fire", ...ed("Harry Potter ve Ateş Kadehi", ["tur"], 9) };
  assertEquals(await inLang("tr", () => localEdition(hp)), { title: "Harry Potter ve Ateş Kadehi", coverId: 9 });
  assertEquals(await inLang("en", () => localEdition(hp)), null);
  const witcher = { title: "Ostatnie Życzenie", ...ed("The Last Wish", ["eng"]) };
  assertEquals(await inLang("tr", () => localEdition(witcher)), { title: "The Last Wish", coverId: null });
  assertEquals(await inLang("en", () => localEdition(witcher)), { title: "The Last Wish", coverId: null });
  // Başka dildeki baskı, aynı ad ya da baskı yok: eser adı kalır.
  assertEquals(
    await inLang("tr", () => localEdition({ title: "Miecz przeznaczenia", ...ed("La spada", ["ita"]) })),
    null,
  );
  assertEquals(await inLang("tr", () => localEdition({ title: "Dune", ...ed("Dune", ["eng"]) })), null);
  assertEquals(await inLang("tr", () => localEdition({ title: "Dune" })), null);
  // Seri eki atılır.
  assertEquals(
    (
      await inLang("en", () =>
        localEdition({ title: "X", ...ed("Harry Potter and the Deathly Hallows (Harry Potter, Book 7)", ["eng"]) }),
      )
    )?.title,
    "Harry Potter and the Deathly Hallows",
  );
});

Deno.test("searchOpenLibrary: baskı adı kayda, eser adı work_title'a; İngilizce istekte en katmanı", async () => {
  const stub = stubFetch(() => ({
    docs: [
      {
        key: "/works/OL82586W",
        title: "Harry Potter and the Goblet of Fire",
        author_name: ["J. K. Rowling"],
        language: ["eng", "tur"],
        edition_count: 300,
        ratings_count: 373,
        cover_i: 1,
        ...ed("Harry Potter ve Ateş Kadehi", ["tur"], 2),
      },
    ],
  }));
  try {
    const [tr] = await inLang("tr", () => searchOpenLibrary("ateş kadehi"));
    assertEquals(
      [tr.item.title, tr.item.poster_url],
      ["Harry Potter ve Ateş Kadehi", "https://covers.openlibrary.org/b/id/2-L.jpg"],
    );
    assertEquals(tr.item.metadata.work_title, "Harry Potter and the Goblet of Fire");
    assertEquals(tr.item.metadata.en, undefined);
    assertEquals(stub.calls[0].url.searchParams.get("lang"), "tr");
    // Türkçe baskı adıyla aranınca da tam eşleşme puanı alır.
    assertEquals(tr.score > 2, true);

    const [en] = await inLang("en", () => searchOpenLibrary("goblet of fire"));
    assertEquals(en.item.title, "Harry Potter and the Goblet of Fire");
    assertEquals(en.item.metadata._lang, "en");
    assertEquals(stub.calls[1].url.searchParams.get("lang"), "en");
  } finally {
    stub.restore();
  }
});

Deno.test("cachedBookResult: katalogdaki Türkçe baskı adı İngilizce kullanıcıya eser adıyla", async () => {
  const row = {
    title: "Harry Potter ve Ateş Kadehi",
    original_title: "J. K. Rowling",
    year: 2000,
    poster_url: "https://tr.jpg",
    genres: null,
    metadata: { work_title: "Harry Potter and the Goblet of Fire", vote_count: 9 },
  };
  const tr = await inLang("tr", () => cachedBookResult(row, "ateş kadehi"));
  const en = await inLang("en", () => cachedBookResult(row, "goblet of fire"));
  assertEquals([tr.item.title, en.item.title], ["Harry Potter ve Ateş Kadehi", "Harry Potter and the Goblet of Fire"]);
  // İki dilde de adın içinde geçtiği için eşleşme puanı alır (0.5 + log10(10)).
  assertEquals([tr.score, en.score], [1.5, 1.5]);
  assertEquals(tr.item.genres, []);
});

Deno.test(
  "improveEditions: yanlış dilde / Türkçe harfsiz seçilen baskı, dil süzgeçli tek sorguyla düzelir",
  async () => {
    const witcher = {
      key: "/works/OL1W",
      title: "Ostatnie Życzenie",
      language: ["pol", "eng"],
      ...ed("Miecz przeznaczenia", ["ita"]),
    };
    const hp = {
      key: "/works/OL2W",
      title: "Harry Potter and the Chamber of Secrets",
      language: ["eng", "tur"],
      ...ed("Harry Potter ve sirlar odasi", ["tur"]),
    };
    const cyrillic = {
      key: "/works/OL3W",
      title: "Krew elfów",
      language: ["pol", "eng"],
      ...ed("Krew elfów", ["pol"]),
    };
    const fine = { key: "/works/OL4W", title: "Dune", language: ["eng", "tur"], ...ed("Dune Çölü", ["tur"]) };
    const polishOnly = { key: "/works/OL5W", title: "Lalka", language: ["pol"], ...ed("Lalka", ["pol"]) };
    const stub = stubFetch((url) => {
      // İkinci adım: hâlâ uygun baskısı olmayan eserin (Kiril etiketli) baskı listesi.
      if (url.pathname === "/works/OL3W/editions.json") {
        return { entries: [{ title: "Blood of Elves", languages: [{ key: "/languages/eng" }] }] };
      }
      // Yalnızca düzeltilecek eserler istenir; dil süzgeci sorguda.
      const q = url.searchParams.get("q") ?? "";
      assertEquals(q.includes("OL4W") || q.includes("OL5W"), false);
      assertEquals(q.endsWith("AND language:(tur OR eng)"), true);
      return {
        docs: [
          { key: "/works/OL1W", editions: { docs: [{ title: "The Last Wish", language: ["eng"], cover_i: 7 }] } },
          { key: "/works/OL2W", editions: { docs: [{ title: "Harry Potter ve Sırlar Odası", language: ["tur"] }] } },
          { key: "/works/OL3W", editions: { docs: [{ title: "Кровь эльфов", language: ["eng"] }] } },
        ],
      };
    });
    try {
      const docs = [witcher, hp, cyrillic, fine, polishOnly];
      await inLang("tr", () => improveEditions(docs));
      assertEquals(stub.calls.length, 2);
      const titles = await inLang("tr", () => docs.map((d) => localEdition(d)?.title ?? d.title));
      assertEquals(titles, ["The Last Wish", "Harry Potter ve Sırlar Odası", "Blood of Elves", "Dune Çölü", "Lalka"]);
    } finally {
      stub.restore();
    }
  },
);

Deno.test("improveEditions: Open Library hatasında ilk seçim kalır, düzeltilecek eser yoksa istek yok", async () => {
  const witcher = { key: "/works/OL1W", title: "Ostatnie Życzenie", language: ["eng"], ...ed("Lalka", ["pol"]) };
  const stub = stubFetch(() => {
    throw new Error("ağ yok");
  });
  try {
    await inLang("tr", () => improveEditions([witcher]));
    assertEquals(witcher.editions.docs[0].title, "Lalka");
    stub.calls.length = 0;
    await inLang("tr", () => improveEditions([{ key: "/works/OL9W", title: "X", language: ["pol"] }]));
    assertEquals(stub.calls.length, 0);
  } finally {
    stub.restore();
  }
});

Deno.test("pickFromEditions: Kiril etiketliyi atlar, en sık yazım; Türkçede Türkçe harfli baskı önde", async () => {
  const lw = (title: string, l: string, covers?: number[]) => ({
    title,
    languages: [{ key: `/languages/${l}` }],
    covers,
  });
  const entries = [
    lw("Последнее желание", "eng"),
    lw("Last Wish", "eng"),
    lw("The Last Wish", "eng", [5]),
    lw("The Last Wish", "eng"),
    lw("Ostatnie życzenie", "pol"),
  ];
  assertEquals(await inLang("tr", () => pickFromEditions("Ostatnie Życzenie", entries)), {
    title: "The Last Wish",
    language: ["eng"],
    cover_i: 5,
  });
  const tr = [lw("Son Dilek", "tur"), lw("Son Dilek", "tur"), lw("Sön Dılek", "tur"), lw("The Last Wish", "eng")];
  assertEquals((await inLang("tr", () => pickFromEditions("Ostatnie Życzenie", tr)))?.title, "Sön Dılek");
  assertEquals((await inLang("en", () => pickFromEditions("Ostatnie Życzenie", tr)))?.title, "The Last Wish");
  assertEquals(await inLang("tr", () => pickFromEditions("Lalka", [lw("Lalka", "pol")])), null);
});

Deno.test("isComicVolume: manga / çizgi roman ciltleri çıkar, uyarlaması olan romanlar kalır (gerçek Open Library konuları)", () => {
  const comic = ["Comic books, strips", "Graphic novels"];
  // Manga ve çizgi roman ciltleri.
  assertEquals(
    isComicVolume({ title: "Naruto 01", subject: ["Comics & graphic novels, east asian style, manga, fantasy"] }),
    true,
  );
  assertEquals(isComicVolume({ title: "ONE PIECE 1", subject: ["form:manga", "form:graphic novel"] }), true);
  assertEquals(isComicVolume({ title: "ワンパンマン 1", subject: ["Manga", ...comic] }), true);
  assertEquals(isComicVolume({ title: "Spirited Away, Volume 3", subject: comic }), true);
  assertEquals(isComicVolume({ title: "Batman & Robin, Vol 2", subject: comic }), true);
  assertEquals(isComicVolume({ title: "Maximum Ride. The Manga 1", subject: comic }), true);
  assertEquals(isComicVolume({ title: "나 혼자만 레벨업 1 (comic)", subject: [] }), true);
  // Uyarlaması yüzünden çizgi roman konusu taşıyan romanlar, manga hakkında kitaplar, cilt numaralı romanlar.
  assertEquals(isComicVolume({ title: "Dune", subject: comic }), false);
  assertEquals(isComicVolume({ title: "The Hobbit", subject: ["Graphic novels", "Fantasy"] }), false);
  assertEquals(isComicVolume({ title: "Witch & Wizard", subject: ["Comics & graphic novels, manga, fantasy"] }), false);
  assertEquals(isComicVolume({ title: "How to Draw Manga", subject: ["Manga", "Comic books, strips"] }), false);
  assertEquals(isComicVolume({ title: "Suc ve Ceza-Cilt 1", subject: ["Fiction", "Murder"] }), false);
  assertEquals(isComicVolume({ title: "ノルウェイの森", subject: ["Fiction", "Japanese fiction"] }), false);
  assertEquals(isComicVolume({ title: "Kuyucaklı Yusuf" }), false);
});

Deno.test("isJunkBook: boyama, quiz, defter, çizgi roman uyarlaması ve spam çıkar; gerçek kitaplar kalır", () => {
  for (const t of [
    "Red Dead Redemption 2 Coloring Book",
    "Dinosaur Coloring Book for Kids Ages 3-12",
    "Saving Private Ryan Quizzes",
    "Saving Private Ryan Movie Quiz : Saving Private Ryan Questions",
    "Saving Private Ryan Trivia",
    "Kurzgesagt Gratitude Journal",
    "Spirited Away Journal",
    "dota 2 bet sites",
    "Suc ve Ceza (Cizgi Roman)",
  ]) assertEquals(isJunkBook({ title: t }), true, t);
  for (const t of [
    "Pop Quiz",
    "A Journal of the Plague Year",
    "The Art of the Witcher",
    "Portal 2 The Official Guide",
    "Suç ve Ceza",
    "Kürk Mantolu Madonna",
  ]) assertEquals(isJunkBook({ title: t }), false, t);
});

Deno.test("preferRecentBooks: son 10 yılın kitapları sırasıyla öne, eskiler sona", () => {
  const now = new Date("2026-12-22");
  const works = [
    { t: "Atomic Habits", first_publish_year: 2018 },
    { t: "48 Laws of Power", first_publish_year: 1998 },
    { t: "How to Win Friends", first_publish_year: 1936 },
    { t: "Fourth Wing", first_publish_year: 2023 },
    { t: "Yılsız" },
    { t: "Sunrise on the Reaping", first_publish_year: 2025 },
  ];
  assertEquals(
    preferRecentBooks(works, 4, now).map((w) => w.t),
    ["Atomic Habits", "Fourth Wing", "Sunrise on the Reaping", "48 Laws of Power"],
  );
  assertEquals(preferRecentBooks(works, 10, now).length, 6);
  assertEquals(preferRecentBooks([{ t: "Eski", first_publish_year: 2016 }], 5, now).length, 1);
});

Deno.test("aktarma: aynı kitap alt başlık, seri eki ve Türkçe harf farkıyla tanınır", () => {
  const ed = (title: string, local?: string) => ({ title, editions: local ? { docs: [{ title: local }] } : undefined });
  assertEquals(sameBook(ed("Sapiens"), "Sapiens: İnsan Türünün Kısa Bir Tarihi"), 2);
  assertEquals(sameBook(ed("Kurk Mantolu Madonna"), "Kürk Mantolu Madonna"), 2);
  assertEquals(sameBook(ed("Prestuplenie i nakazanie", "Suç ve Ceza"), "Suç ve Ceza"), 2);
  assertEquals(sameBook(ed("Körlük - Görmek"), "Körlük"), 1);
  assertEquals(sameBook(ed("Dune Messiah"), "Dün"), 0);
  assertEquals(sameBook(ed("Körleşme"), "Körlük"), 0);
});

Deno.test("aktarma: ISBN'ler tek istekte, bulunamayan ad + yazarla", async () => {
  const real = globalThis.fetch;
  const urls: URL[] = [];
  globalThis.fetch = ((input: URL) => {
    const url = new URL(input);
    urls.push(url);
    const d = (key: string, title: string) => ({ key, title, author_name: ["Yazar Adı"], language: ["tur"], editions: { docs: [{ title, language: ["tur"] }] } });
    const body = url.pathname === "/api/books"
      ? { "ISBN:9789750718533": { details: { works: [{ key: "/works/OL1W" }] } } }
      : { docs: url.searchParams.get("q") ? [d("/works/OL1W", "Şeker Portakalı")] : [d("/works/OL2W", "Başka"), d("/works/OL4W", "Körlük - Görmek"), d("/works/OL3W", "Körlük")] };
    return Promise.resolve(new Response(JSON.stringify(body)));
  }) as typeof fetch;
  try {
    const hits = await matchBooks([
      { title: "Şeker Portakalı", author: "Yazar", isbn: "9789750718533" },
      { title: "Körlük", author: "Yazar", isbn: "9789750718534" },
      { title: "Olmayan", author: null, isbn: null },
    ]);
    assertEquals(hits.map((h) => h?.external_id ?? null), ["book:OL1W", "book:OL3W", null]);
    assertEquals(urls.length, 4);
    assertEquals(urls[0].searchParams.get("bibkeys"), "ISBN:9789750718533,ISBN:9789750718534");
  } finally {
    globalThis.fetch = real;
  }
});
