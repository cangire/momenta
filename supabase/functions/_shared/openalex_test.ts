import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  getOpenAlexAuthor,
  getOpenAlexWork,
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

Deno.test("openAlexCorner: konu başına 3, açık erişim önce, en kalabalık 8 konu, konusuz atılır", async () => {
  const field = (f: string) => ({ primary_topic: { field: { display_name: f } } });
  const results = [
    ...["a", "b", "c", "d"].map((x) => work(`Wm${x}`, field("Medicine"))),
    work("Wmoa", { ...field("Medicine"), open_access: { oa_url: "https://oa" } }),
    ...Array.from({ length: 8 }, (_, i) => work(`Wf${i}`, field(`Alan ${i}`))),
    ...Array.from({ length: 8 }, (_, i) => work(`Wf${i}b`, field(`Alan ${i}`))),
    work("Wnone", { primary_topic: null }),
  ];
  await withOa(
    () => ({ results }),
    async (urls) => {
      const items = await openAlexCorner();
      const ids = items.map((i) => i.external_id);
      // Tıp en kalabalık konu: ilk sırada, açık erişimli olan başta, en fazla 3.
      assertEquals(ids.slice(0, 3), ["article:Wmoa", "article:Wma", "article:Wmb"]);
      assertEquals(ids.includes("article:Wnone"), false);
      // 9 konu var, 8'i alınır: 3 + 7 × 2.
      assertEquals(items.length, 17);
      const f = urls()[0].searchParams.get("filter")!;
      assertEquals(f.startsWith("language:tr,authorships.countries:TR,from_publication_date:"), true);
    },
  );
});

Deno.test("OpenAlex hata verirse durum koduyla fırlatılır", async () => {
  await withOa(
    () => new Response("rate limited", { status: 429 }),
    async () => {
      await assertRejects(() => searchOpenAlex("x y"), Error, "OpenAlex hatası: 429 rate limited");
    },
  );
});
