import { stubFetch } from "./testing/fetch-stub.ts";
import { assertEquals } from "jsr:@std/assert@1";
import {
  getTmdbDetail,
  isLatin,
  pickTitles,
  pickTrProviders,
  tmdbCountryOptions,
  tmdbDiscoverQuery,
  toCatalogItem,
  trailerVariant,
} from "./tmdb.ts";
import { withLang } from "./i18n.ts";

Deno.test("isLatin: Latin alfabesi / rakam / noktalama", () => {
  assertEquals(isLatin("Hunter x Hunter: 2011"), true);
  assertEquals(isLatin("Amélie"), true);
  assertEquals(isLatin("進撃の巨人"), false);
  assertEquals(isLatin("Брат"), false);
});

Deno.test("pickTitles: Latin orijinal ad önde, yerel ad altta; değilse yerel ad", () => {
  assertEquals(pickTitles("Başlangıç", "Inception"), { title: "Inception", subtitle: "Başlangıç" });
  assertEquals(pickTitles("Inception", "Inception"), { title: "Inception", subtitle: null });
  assertEquals(pickTitles("Titan'a Saldırı", "進撃の巨人"), { title: "Titan'a Saldırı", subtitle: "進撃の巨人" });
  assertEquals(pickTitles("Yerel", null), { title: "Yerel", subtitle: null });
});

Deno.test("trailerVariant: dublaj / altyazı", () => {
  assertEquals(trailerVariant("Dublajlı Fragman"), "dub");
  assertEquals(trailerVariant("Türkçe Alt Yazılı Resmi Fragman"), "sub");
  assertEquals(trailerVariant("Türkçe Altyazılı"), "sub");
  assertEquals(trailerVariant("Official Trailer"), null);
  assertEquals(trailerVariant(undefined), null);
});

Deno.test(
  "searchTmdb: yalnızca kesme işaretiyle eşleşen film ('d'une' → 'dune') gerçek eşleşmelerin altında",
  async () => {
    Deno.env.set("TMDB_API_READ_TOKEN", "test");
    const { stubFetch } = await import("./testing/fetch-stub.ts");
    const { searchTmdb } = await import("./tmdb.ts");
    const stub = stubFetch(() => ({
      results: [
        { id: 1, media_type: "movie", title: "Dune: Part Two", original_title: "Dune: Part Two", vote_count: 7000 },
        {
          id: 2,
          media_type: "movie",
          title: "Anatomy of a Fall",
          original_title: "Anatomie d'une chute",
          vote_count: 4500,
        },
        { id: 3, media_type: "movie", title: "Dune", original_title: "Dune", vote_count: 300 },
      ],
    }));
    try {
      const ranked = (await searchTmdb("dune")).sort((a, b) => b.score - a.score).map((r) => r.item.title);
      assertEquals(ranked, ["Dune: Part Two", "Dune", "Anatomie d'une chute"]);
    } finally {
      stub.restore();
    }
  },
);

Deno.test("searchTmdb: yalnızca film aranınca film ucu; tür bilgisi gelmese de film sayılır", async () => {
  Deno.env.set("TMDB_API_READ_TOKEN", "test");
  const { stubFetch } = await import("./testing/fetch-stub.ts");
  const { searchTmdb } = await import("./tmdb.ts");
  let path = "";
  const stub = stubFetch((url: string | URL | Request) => {
    path = new URL(url instanceof Request ? url.url : url).pathname;
    return { results: [{ id: 3, title: "Dune", original_title: "Dune", vote_count: 300 }] };
  });
  try {
    assertEquals((await searchTmdb("dune", "movie")).map((r) => r.item.type), ["movie"]);
    assertEquals(path, "/3/search/movie");
  } finally {
    stub.restore();
  }
});

Deno.test("toCatalogItem: içerik adı tercihi için orig_title ve local_title", async () => {
  const godfather = { id: 238, media_type: "movie", title: "Baba", original_title: "The Godfather" };
  const spirited = { id: 129, media_type: "movie", title: "Ruhların Kaçışı", original_title: "千と千尋の神隠し" };
  const run = (l: string, r: unknown) =>
    withLang(() => Response.json(toCatalogItem(r as Parameters<typeof toCatalogItem>[0])))(
      new Request("http://x", { headers: { "Accept-Language": l } }),
    ).then((x) => x.json());
  const tr = await run("tr", godfather);
  assertEquals([tr.title, tr.metadata.orig_title, tr.metadata.local_title], ["The Godfather", "The Godfather", "Baba"]);
  // Orijinal ad Latin değil: ad zaten yerel, orig_title / local_title yazılmaz.
  const jp = await run("tr", spirited);
  assertEquals([jp.title, jp.metadata.orig_title, jp.metadata.local_title], ["Ruhların Kaçışı", undefined, undefined]);
  // İngilizce istek: yerel ad en katmanında.
  const en = await run("en", { ...godfather, title: "The Godfather Part I" });
  assertEquals([en.metadata.local_title, en.metadata.en.local_title], [undefined, "The Godfather Part I"]);
});

Deno.test("tmdbLocalized: İngilizce katmanda ad aramadaki kuralla (orijinal ad Latin ise o)", async () => {
  Deno.env.set("TMDB_API_READ_TOKEN", "test");
  const { stubFetch } = await import("./testing/fetch-stub.ts");
  const { tmdbLocalized } = await import("./tmdb.ts");
  const replies: Record<string, unknown> = {
    "/movie/2": { title: "Anatomy of a Fall", original_title: "Anatomie d'une chute", tagline: "" },
    "/movie/129": { title: "Spirited Away", original_title: "千と千尋の神隠し" },
    "/movie/238": { title: "The Godfather", original_title: "The Godfather" },
  };
  const stub = stubFetch((url) => replies[url.pathname.replace("/3", "")] ?? {});
  try {
    const fall = await tmdbLocalized("movie", 2);
    assertEquals(
      [fall.title, fall.original_title, fall.local_title],
      ["Anatomie d'une chute", "Anatomy of a Fall", "Anatomy of a Fall"],
    );
    const spirited = await tmdbLocalized("movie", 129);
    assertEquals(
      [spirited.title, spirited.original_title, spirited.local_title],
      ["Spirited Away", "千と千尋の神隠し", undefined],
    );
    const godfather = await tmdbLocalized("movie", 238);
    assertEquals(
      [godfather.title, godfather.original_title, godfather.local_title],
      ["The Godfather", null, undefined],
    );
  } finally {
    stub.restore();
  }
});

const discoverBase = { genres: [], yearFrom: null, yearTo: null, minRating: 0, sort: "popular" as const, page: 1 };

Deno.test("tmdbDiscoverQuery: ülke ve platform süzgeci yoksa eklenmez", () => {
  const q = tmdbDiscoverQuery("tv", discoverBase, "2026-12-17");
  assertEquals(q.with_origin_country, undefined);
  assertEquals(q.with_watch_providers, undefined);
  assertEquals(q.watch_region, undefined);
  assertEquals(q["first_air_date.lte"], "2026-12-17");
});

Deno.test("tmdbDiscoverQuery: Kore dizileri, Netflix ya da Prime'da (Türkiye, abonelik / ücretsiz)", () => {
  const q = tmdbDiscoverQuery("tv", { ...discoverBase, country: "KR", providers: [8, 119] }, "2026-12-17");
  assertEquals(q.with_origin_country, "KR");
  assertEquals(q.with_watch_providers, "8|119");
  assertEquals(q.watch_region, "TR");
  assertEquals(q.with_watch_monetization_types, "flatrate|free|ads");
});

Deno.test("tmdbDiscoverQuery: puan sıralamasında oy eşiği, süzgeç varken düşer (küçük havuz)", () => {
  assertEquals(tmdbDiscoverQuery("movie", { ...discoverBase, sort: "rating" }, "2026-12-17")["vote_count.gte"], "200");
  assertEquals(
    tmdbDiscoverQuery("movie", { ...discoverBase, sort: "rating", country: "TR" }, "2026-12-17")["vote_count.gte"],
    "50",
  );
});

Deno.test("pickTrProviders: yaygın Türk platformları sırayla; mağaza / kanal / az bilinenler elenir", () => {
  const r = (id: number, name: string, prio = 50) => ({
    provider_id: id,
    provider_name: name,
    logo_path: null,
    display_priorities: { TR: prio },
  });
  const list = pickTrProviders([
    r(475, "DOCSVILLE", 1),
    r(2, "Apple TV Store", 2),
    r(2791, "JustWatch TV Beta", 3),
    r(8, "Netflix", 4),
    r(1771, "Exxen"),
    r(119, "Amazon Prime Video"),
    r(1899, "HBO Max"),
    r(2100, "Amazon Prime Video with Ads"),
    r(337, "Disney Plus"),
    r(342, "puhutv"),
  ]);
  assertEquals(
    list.map((p) => p.name),
    ["Netflix", "Amazon Prime Video", "Disney Plus", "HBO Max", "Exxen", "puhutv"],
  );
});

Deno.test("pickTrProviders: az eşleşirse TMDB sırası (mağazalar yine elenir)", () => {
  const list = pickTrProviders([
    { provider_id: 2, provider_name: "Apple TV Store", logo_path: "/a.jpg", display_priorities: { TR: 1 } },
    { provider_id: 9, provider_name: "Foo", logo_path: "/f.jpg", display_priorities: { TR: 2 } },
  ]);
  assertEquals(list, [{ id: 9, name: "Foo", logoUrl: "https://image.tmdb.org/t/p/w92/f.jpg" }]);
});

Deno.test("pickTrProviders: TMDB'deki farklı adlar eşlenir (TOD TV, Apple TV)", () => {
  const r = (id: number, name: string) => ({ provider_id: id, provider_name: name, logo_path: null });
  const names = pickTrProviders([
    r(8, "Netflix"),
    r(119, "Amazon Prime Video"),
    r(337, "Disney Plus"),
    r(1950, "TOD TV"),
    r(350, "Apple TV"),
    r(2, "Apple TV Store"),
    r(2300, "Turk On Video Amazon Channel"),
  ]).map((p) => p.name);
  assertEquals(names, ["Netflix", "Amazon Prime Video", "Disney Plus", "TOD TV", "Apple TV"]);
});

Deno.test("tmdbCountryOptions: yalnızca sonucu olan ülkeler, seçili tür ve platformla; önbellekte", async () => {
  Deno.env.set("TMDB_API_READ_TOKEN", "test");
  const stub = stubFetch((url) => ({
    total_results: ["IN", "MX", "CN"].includes(url.searchParams.get("with_origin_country") ?? "") ? 0 : 5,
  }));
  try {
    const p = {
      genres: ["Animasyon"],
      yearFrom: null,
      yearTo: null,
      minRating: 0,
      sort: "rating" as const,
      page: 3,
      country: "KR",
      providers: [8],
    };
    const list = await tmdbCountryOptions("tv", p);
    assertEquals(list, ["TR", "KR", "US", "GB", "JP", "ES", "FR", "DE", "IT"]);
    assertEquals(stub.calls.length, 12);
    const q = stub.calls[0].url.searchParams;
    assertEquals([q.get("page"), q.get("with_watch_providers"), q.get("with_genres") !== null], ["1", "8", true]);
    // Aynı süzgeç (sayfa / sıralama / seçili ülke farklı): yeniden sorulmaz.
    await tmdbCountryOptions("tv", { ...p, page: 1, sort: "popular", country: null });
    assertEquals(stub.calls.length, 12);
  } finally {
    stub.restore();
  }
});

Deno.test("getTmdbDetail: yayınlanan son bölüm ve sıradaki; özel bölüm (0. sezon) sayılmaz", async () => {
  Deno.env.set("TMDB_API_KEY", "k");
  Deno.env.set("TMDB_ACCESS_TOKEN", "k");
  let last = { season_number: 2, episode_number: 8 };
  const stub = stubFetch(() => ({
    overview: "x",
    last_episode_to_air: last,
    next_episode_to_air: { season_number: 2, episode_number: 9, air_date: "2026-12-27" },
  }));
  try {
    const next = { season: 2, episode: 9, date: "2026-12-27" };
    assertEquals((await getTmdbDetail("tv", 1)).aired, { last: { season: 2, episode: 8 }, next });
    last = { season_number: 0, episode_number: 3 };
    assertEquals((await getTmdbDetail("tv", 1)).aired, { last: null, next });
  } finally {
    stub.restore();
  }
});
