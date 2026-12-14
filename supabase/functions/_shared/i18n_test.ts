import { assertEquals } from "jsr:@std/assert@1";
import {
  displayTitles,
  titleNames,
  withTitles,
  L,
  lang,
  langOf,
  localMedia,
  region,
  regionOf,
  titleModeOf,
  withLang,
} from "./i18n.ts";

const req = (h: Record<string, string>) => new Request("http://localhost/home", { headers: h });

Deno.test("langOf / regionOf", () => {
  assertEquals(langOf(req({ "Accept-Language": "en-US" })), "en");
  assertEquals(langOf(req({})), "tr");
  assertEquals(regionOf(req({ "X-Region": "de" }), "en"), "DE");
  assertEquals(regionOf(req({ "X-Region": "bogus" }), "en"), "US");
  assertEquals(regionOf(req({}), "tr"), "TR");
});

Deno.test("withLang: istek boyunca dil ve bölge, hata 500 olarak döner", async () => {
  const h = withLang(() => new Response(JSON.stringify({ l: lang(), r: region(), t: L("merhaba", "hello") })));
  const body = await (await h(req({ "Accept-Language": "en", "X-Region": "GB" }))).json();
  assertEquals(body, { l: "en", r: "GB", t: "hello" });

  const failing = withLang(() => {
    throw new Error("kaboom");
  });
  const res = await failing(req({}));
  assertEquals(res.status, 500);
  assertEquals((await res.json()).error, "internal_error");
});

Deno.test("localMedia: İngilizce istekte metadata.en, yoksa Türkçe kayıt", async () => {
  const m = {
    title: "Kırmızı Bülten",
    poster_url: "https://tr.jpg",
    metadata: {
      overview: "Türkçe özet",
      en: { title: "Red Notice", poster_url: "https://en.jpg", overview: "English" },
    },
  };
  const bare = { title: "Dexter: New Blood", poster_url: null, metadata: { overview: "Türkçe özet" } };
  const run = (l: string, f: () => unknown) =>
    withLang(() => Response.json(f()))(req({ "Accept-Language": l })).then((r) => r.json());
  assertEquals(await run("en", () => localMedia(m)), {
    title: "Red Notice",
    posterUrl: "https://en.jpg",
    overview: "English",
  });
  assertEquals(await run("tr", () => localMedia(m)), {
    title: "Kırmızı Bülten",
    posterUrl: "https://tr.jpg",
    overview: "Türkçe özet",
  });
  // İngilizce katman yoksa (ya da boşsa) Türkçe değer.
  assertEquals(await run("en", () => localMedia(bare)), {
    title: "Dexter: New Blood",
    posterUrl: null,
    overview: "Türkçe özet",
  });
  assertEquals(await run("en", () => localMedia({ ...m, metadata: { en: { title: " " } } })), {
    title: "Kırmızı Bülten",
    posterUrl: "https://tr.jpg",
    overview: null,
  });
});

Deno.test("localMedia: kitapta İngilizce katman yoksa eser adı (work_title)", async () => {
  const book = {
    title: "Harry Potter ve Ateş Kadehi",
    poster_url: null,
    metadata: { work_title: "Harry Potter and the Goblet of Fire" },
  };
  const run = (l: string) =>
    withLang(() => Response.json(localMedia(book)))(req({ "Accept-Language": l })).then((r) => r.json());
  assertEquals((await run("en")).title, "Harry Potter and the Goblet of Fire");
  assertEquals((await run("tr")).title, "Harry Potter ve Ateş Kadehi");
});

Deno.test("titleModeOf: X-Title-Mode başlığı, bilinmeyen değer auto", () => {
  assertEquals(titleModeOf(req({ "X-Title-Mode": "original" })), "original");
  assertEquals(titleModeOf(req({ "X-Title-Mode": "LOCAL" })), "local");
  assertEquals(titleModeOf(req({ "X-Title-Mode": "x" })), "auto");
  assertEquals(titleModeOf(req({})), "auto");
});

Deno.test("displayTitles: içerik adı tercihine göre ad ve ikinci satır", async () => {
  const film = {
    type: "movie",
    title: "The Godfather",
    original_title: "Baba",
    metadata: { orig_title: "The Godfather", local_title: "Baba" },
  };
  const book = {
    type: "book",
    title: "Harry Potter ve Ateş Kadehi",
    original_title: "J. K. Rowling",
    metadata: { work_title: "Harry Potter and the Goblet of Fire" },
  };
  const run = (h: Record<string, string>, m: Parameters<typeof displayTitles>[0]) =>
    withLang(() => Response.json(displayTitles(m)))(req(h)).then((r) => r.json());
  // auto: kayıt olduğu gibi.
  assertEquals(await run({}, film), { title: "The Godfather", originalTitle: "Baba" });
  assertEquals(await run({}, book), { title: "Harry Potter ve Ateş Kadehi", originalTitle: "J. K. Rowling" });
  // local: film Türkçe, ikinci satırda orijinal; kitap değişmez.
  assertEquals(await run({ "X-Title-Mode": "local" }, film), { title: "Baba", originalTitle: "The Godfather" });
  assertEquals((await run({ "X-Title-Mode": "local" }, book)).title, "Harry Potter ve Ateş Kadehi");
  // original: kitap eser adıyla, ikinci satır yazar kalır.
  assertEquals(await run({ "X-Title-Mode": "original" }, book), {
    title: "Harry Potter and the Goblet of Fire",
    originalTitle: "J. K. Rowling",
  });
  // İngilizce + local: en.local_title.
  const enFilm = {
    ...film,
    metadata: { ...film.metadata, en: { title: "Anatomie d'une chute", local_title: "Anatomy of a Fall" } },
  };
  assertEquals((await run({ "Accept-Language": "en", "X-Title-Mode": "local" }, enFilm)).title, "Anatomy of a Fall");
  // Yerel adı olmayan kayıt (eski veri): auto ad.
  const bare = { type: "movie", title: "Dune", original_title: null, metadata: {} };
  assertEquals(await run({ "X-Title-Mode": "local" }, bare), { title: "Dune", originalTitle: null });
});

Deno.test("titleNames / withTitles: önbellekte Otomatik ad, seçim yanıtta uygulanır", async () => {
  const meta = {
    tmdb_id: 238,
    vote_average: 8.7,
    orig_title: "The Godfather",
    local_title: "Baba",
    en: { title: "The Godfather", overview: "uzun", local_title: "The Godfather Part I" },
  };
  // Önbelleğe yalnızca ad bilgileri girer (özet, puan vb. değil).
  const names = titleNames(meta);
  assertEquals(names, {
    orig_title: "The Godfather",
    local_title: "Baba",
    en: { title: "The Godfather", local_title: "The Godfather Part I" },
  });
  assertEquals(titleNames({ tmdb_id: 1 }), undefined);
  const cached = { id: "x", type: "movie", title: "The Godfather", originalTitle: "Baba", names, year: 1972 };
  const run = (h: Record<string, string>) =>
    withLang(() => Response.json(withTitles(cached)))(req(h)).then((r) => r.json());
  assertEquals(await run({}), { id: "x", type: "movie", title: "The Godfather", originalTitle: "Baba", year: 1972 });
  assertEquals(await run({ "X-Title-Mode": "local" }), {
    id: "x",
    type: "movie",
    title: "Baba",
    originalTitle: "The Godfather",
    year: 1972,
  });
  // Eski önbellek öğesi (names yok): olduğu gibi.
  const old = { id: "y", type: "movie", title: "Dune", originalTitle: null };
  assertEquals(
    await withLang(() => Response.json(withTitles(old)))(req({ "X-Title-Mode": "local" })).then((r) => r.json()),
    old,
  );
});
