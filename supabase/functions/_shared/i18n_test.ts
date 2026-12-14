import { assertEquals } from "jsr:@std/assert@1";
import { L, lang, langOf, localMedia, region, regionOf, withLang } from "./i18n.ts";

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
