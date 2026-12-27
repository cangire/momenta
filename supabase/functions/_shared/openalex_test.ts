import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  CORNER_THEMES,
  getOpenAlexAuthor,
  getOpenAlexWork,
  looksTurkish,
  openAlexCorner,
  searchOpenAlex,
  searchOpenAlexAuthors,
} from "./openalex.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

async function withOa<T>(api: (url: URL) => unknown, fn: (urls: () => URL[]) => Promise<T>) {
  const stub = stubFetch((url) => api(url));
  try {
    return await fn(() => stub.calls.map((c) => c.url));
  } finally {
    stub.restore();
  }
}

const work = (id: string, p: Record<string, unknown> = {}) => ({
  id: `https://openalex.org/${id}`,
  display_name: "Climate change and agriculture",
  publication_year: 2021,
  type: "article",
  cited_by_count: 10,
  authorships: [],
  primary_topic: { field: { display_name: "Environmental Science" } },
  ...p,
});

Deno.test("searchOpenAlex: yazarlar, konu, tür ve büyük harfli başlık düzeltmesi", async () => {
  await withOa(
    () => ({
      results: [
        work("W1", {
          display_name: "İKLİM DEĞİŞİKLİĞİ VE TARIM ÜZERİNE BİR İNCELEME",
          type: "dissertation",
          authorships: [
            { author: { id: "https://openalex.org/A1", display_name: "Ayşe" } },
            { author: { id: null, display_name: "Mehmet" } },
            { author: { id: "https://openalex.org/A3", display_name: "Can" } },
          ],
          primary_topic: { field: { display_name: "Social Sciences" }, subfield: { display_name: "Law" } },
          doi: "https://doi.org/10.1/x",
          open_access: { oa_url: "https://oa/x" },
        }),
      ],
    }),
    async () => {
      const [{ item }] = await searchOpenAlex("iklim değişikliği tarım");
      assertEquals(item.external_id, "article:W1");
      assertEquals(item.title, "İklim değişikliği ve tarım üzerine bir inceleme");
      assertEquals(item.original_title, "Ayşe vd.");
      // Geniş alanlarda alt alan, sonra yayın türü.
      assertEquals(item.genres, ["Hukuk", "Tez"]);
      // Kimliği olmayan yazar için boş dize: indeks hizası korunur.
      assertEquals(item.metadata.author_ids, ["A1", "", "A3"]);
      assertEquals(item.metadata.landing_url, "https://doi.org/10.1/x");
      assertEquals(item.metadata.oa_url, "https://oa/x");
    },
  );
});

Deno.test("searchOpenAlex: başlıkta sorgunun çoğu geçmiyorsa atılır (film aramalarını doldurmasın)", async () => {
  await withOa(
    () => ({ results: [work("W1", { display_name: "Inception of neural networks" }), work("W2")] }),
    async () => {
      const res = await searchOpenAlex("climate change");
      assertEquals(
        res.map((r) => r.item.external_id),
        ["article:W2"],
      );
      assertEquals(res[0].item.genres, ["Çevre Bilimleri", "Makale"]);
      assertEquals(res[0].item.original_title, null);
    },
  );
});

Deno.test("OpenAlex anahtarı varsa istekte gider", async () => {
  Deno.env.set("OPENALEX_API_KEY", "k");
  try {
    await withOa(
      () => ({ results: [] }),
      async (urls) => {
        await searchOpenAlex("x y");
        assertEquals(urls()[0].searchParams.get("api_key"), "k");
        assertEquals(urls()[0].pathname, "/works");
      },
    );
  } finally {
    Deno.env.delete("OPENALEX_API_KEY");
  }
});

Deno.test("getOpenAlexWork: özet kelime konumlarından kurulur; tez işareti", async () => {
  await withOa(
    () =>
      work("W1", {
        type: "dissertation",
        abstract_inverted_index: { dünya: [1], Merhaba: [0], "!": [2] },
        primary_location: { landing_page_url: "https://dergipark/x" },
      }),
    async () => {
      assertEquals(await getOpenAlexWork("W1"), {
        overview: "Merhaba dünya !",
        topics: ["Çevre Bilimleri", "Tez"],
        oaUrl: null,
        landingUrl: "https://dergipark/x",
        isThesis: true,
      });
    },
  );
  await withOa(
    () => work("W2", { abstract_inverted_index: null, type: "bilinmeyen" }),
    async () => {
      const d = await getOpenAlexWork("W2");
      assertEquals(d.overview, null);
      assertEquals(d.topics, ["Çevre Bilimleri", "Makale"]);
    },
  );
});

Deno.test("searchOpenAlexAuthors: az yayını olan ya da adı eşleşmeyenler atılır", async () => {
  await withOa(
    () => ({
      results: [
        { id: "https://openalex.org/A1", display_name: "Ali Yılmaz", works_count: 5, cited_by_count: 9 },
        { id: "https://openalex.org/A2", display_name: "Ali Yılmaz", works_count: 40, cited_by_count: 900 },
        { id: "https://openalex.org/A3", display_name: "Veli Kaya", works_count: 99, cited_by_count: 9 },
        {
          id: "https://openalex.org/A4",
          display_name: "Ali Yılmazer",
          works_count: 12,
          cited_by_count: 0,
          last_known_institutions: [{ display_name: "ODTÜ" }],
        },
      ],
    }),
    async () => {
      const res = await searchOpenAlexAuthors("ali yılmaz");
      assertEquals(
        res.map((r) => r.id),
        ["oa:A2", "oa:A4"],
      );
      assertEquals(res[0].knownFor, "40 yayın");
      assertEquals(res[1].knownFor, "ODTÜ");
    },
  );
});

Deno.test("getOpenAlexAuthor: yazar ve en çok atıf alan yayınları", async () => {
  await withOa(
    (url) =>
      url.pathname === "/works"
        ? { results: [work("W1")] }
        : { display_name: "Ali", works_count: 40, cited_by_count: 900, last_known_institutions: [] },
    async (urls) => {
      const a = await getOpenAlexAuthor("A2");
      assertEquals(a.institution, null);
      assertEquals(
        a.works.map((w) => w.external_id),
        ["article:W1"],
      );
      const w = urls().find((u) => u.pathname === "/works")!;
      assertEquals(w.searchParams.get("filter"), "author.id:A2");
      assertEquals(w.searchParams.get("sort"), "cited_by_count:desc");
    },
  );
});

Deno.test("openAlexCorner: konular sabit sırada, konu başına 5, dergi başına 2, ücretsiz okunan Türkçe makaleler", async () => {
  const sub = (id: string, venue: string, p = {}) => ({
    display_name: "Şiirde zaman üzerine",
    primary_topic: {
      field: { display_name: "Arts and Humanities" },
      subfield: { id: `https://openalex.org/subfields/${id}`, display_name: id === "1211" ? "Philosophy" : "History" },
    },
    primary_location: { source: { display_name: venue } },
    open_access: { oa_url: "https://oa" },
    ...p,
  });
  const results = [
    ...["a", "b", "c"].map((x) => work(`Wt${x}`, sub("1202", "Tarih Dergisi"))),
    ...["1", "2", "3", "4", "5"].map((x) => work(`Wv${x}`, sub("1202", `Dergi ${x}`))),
    work("Wen", sub("1211", "X", { display_name: "The history of women in Türkiye" })),
    work("Wkapali", sub("1211", "X", { open_access: { oa_url: null } })),
    work("Wfelsefe", sub("1211", "X")),
    work("Wnone", { primary_topic: null }),
  ];
  await withOa(
    (url) => ({ results: url.searchParams.get("filter")!.includes("title.search") ? [] : results }),
    async (urls) => {
      const items = await openAlexCorner();
      // Felsefe listede önce; Tarih'te aynı dergiden 2, toplam 5.
      assertEquals(
        items.map((i) => i.external_id),
        ["Wfelsefe", "Wta", "Wtb", "Wv1", "Wv2", "Wv3"].map((x) => `article:${x}`),
      );
      assertEquals(items[0].genres[0], "Felsefe");
      const f = urls()[0].searchParams.get("filter")!;
      for (const part of ["language:tr", "is_oa:true", "to_publication_date:", "primary_topic.subfield.id:1211|"]) {
        assertEquals(f.includes(part), true, part);
      }
    },
  );
});

Deno.test("openAlexCorner: temalar başta, makale tekrar etmez, bir tema düşerse raf yine gelir", async () => {
  const oa = { display_name: "İşçi sınıfı üzerine", open_access: { oa_url: "https://oa" } };
  const hist = {
    primary_topic: {
      field: { display_name: "Arts and Humanities" },
      subfield: { id: "https://openalex.org/subfields/1202", display_name: "History" },
    },
  };
  await withOa(
    (url) => {
      const f = url.searchParams.get("filter")!;
      if (f.includes("Gramsci")) return new Response("rate limited", { status: 429 });
      if (f.includes("sendika")) return { results: [work("Wemek", { ...oa, ...hist })] };
      if (f.includes("title.search")) return { results: [] };
      return { results: [work("Wemek", { ...oa, ...hist }), work("Wtarih", { ...oa, ...hist })] };
    },
    async () => {
      const items = await openAlexCorner();
      assertEquals(
        items.map((i) => [i.external_id, i.genres]),
        [
          ["article:Wemek", ["Emek ve Sınıf", "Makale"]],
          ["article:Wtarih", ["Tarih", "Makale"]],
        ],
      );
    },
  );
});

Deno.test("openAlexCorner: Din Bilimleri ne genel konularda ne temalarda", async () => {
  const oa = { display_name: "Sendika ve inanç üzerine", open_access: { oa_url: "https://oa" } };
  const religion = {
    primary_topic: {
      field: { display_name: "Arts and Humanities" },
      subfield: { id: "https://openalex.org/subfields/1212", display_name: "Religious studies" },
    },
  };
  await withOa(
    () => ({ results: [work("Wdin", { ...oa, ...religion })] }),
    async (urls) => {
      assertEquals(await openAlexCorner(), []);
      assertEquals(urls().some((u) => u.searchParams.get("filter")!.includes("1212")), false);
    },
  );
});

Deno.test("CORNER_THEMES: tema başına en fazla 6 kelime (OpenAlex 5 OR sınırı)", () => {
  for (const t of CORNER_THEMES) assertEquals(t.terms.length <= 6, true, t.name);
});

Deno.test("looksTurkish: İngilizce başlık elenir, Türkçe başlıkta geçen İngilizce ad elenmez", () => {
  assertEquals(looksTurkish("Do Gender Role Attitudes Affect the Employment of Individuals in Türkiye?"), false);
  assertEquals(looksTurkish("WOMEN’S MAGAZINES IN TURKEY"), false);
  assertEquals(looksTurkish("Howard Brenton’ın The Romans in Britain Adlı Eserinde Karşı-Hafıza"), true);
  assertEquals(looksTurkish("Burdur Paleolitik Araştırmaları"), true);
  assertEquals(looksTurkish("Kinizm ve ahlak"), true);
});

Deno.test("OpenAlex hata verirse durum koduyla fırlatılır", async () => {
  await withOa(
    () => new Response("rate limited", { status: 429 }),
    async () => {
      await assertRejects(() => searchOpenAlex("x y"), Error, "OpenAlex hatası: 429 rate limited");
    },
  );
});
