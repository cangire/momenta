import { assertEquals } from "jsr:@std/assert@1";
import { essayTopic, feedCorner, feedToItem, FEED_SOURCES, mergeLanes, parseFeed, perspektifTopic } from "./feeds.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

Deno.test("parseFeed: RSS 2.0 öğesi (CDATA, iki kez kodlanmış varlık, görsel, kategori)", () => {
  const xml = `<rss><channel>
    <item>
      <title><![CDATA[Bilim &amp;mdash; Yeni Keşif]]></title>
      <link>https://ornek.org/yazi#yorumlar</link>
      <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
      <description>&lt;p&gt;Kısa &lt;b&gt;özet&lt;/b&gt;&lt;/p&gt;</description>
      <media:content url="https://ornek.org/k.jpg" />
      <category>Bilim</category><category>Uzay</category>
    </item>
    <item><title>Bağlantısız</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;
  assertEquals(parseFeed(xml), [
    {
      title: "Bilim — Yeni Keşif",
      url: "https://ornek.org/yazi",
      published: "2026-12-01T10:00:00.000Z",
      summary: "Kısa özet",
      image: "https://ornek.org/k.jpg",
      categories: ["Bilim", "Uzay"],
      author: null,
    },
  ]);
});

Deno.test("parseFeed: Atom girdisi, http görsel alınmaz, geçersiz tarih null", () => {
  const xml = `<feed>
    <entry>
      <title>Uzun Okuma</title>
      <link href="https://dergi.net/a" />
      <updated>dün</updated>
      <content>&lt;img src="http://dergi.net/g.png"&gt; Metin</content>
      <category term="Kültür" />
    </entry>
  </feed>`;
  const [item] = parseFeed(xml);
  assertEquals(item.url, "https://dergi.net/a");
  assertEquals(item.published, null);
  assertEquals(item.image, null);
  assertEquals(item.categories, ["Kültür"]);
});

Deno.test("mergeLanes: Türkçe yayınlar önce, yayınlar sırayla", () => {
  const lanes = [
    { lang: "tr" as const, items: ["evrim1", "evrim2"] },
    { lang: "en" as const, items: ["quanta1", "quanta2"] },
    { lang: "tr" as const, items: ["bianet1"] },
    { lang: "en" as const, items: ["jacobin1"] },
  ];
  assertEquals(mergeLanes(lanes, "tr"), ["evrim1", "bianet1", "evrim2", "quanta1", "jacobin1", "quanta2"]);
  // Dil önceliği yoksa (İngilizce kullanıcı, yalnızca İngilizce yayınlar) hepsi sırayla.
  assertEquals(mergeLanes(lanes), ["evrim1", "quanta1", "bianet1", "jacobin1", "evrim2", "quanta2"]);
  // Girdi değişmez.
  assertEquals(lanes[0].items, ["evrim1", "evrim2"]);
});

Deno.test("perspektifTopic: Siyaset kategorisi (Türkçe büyük harf) Siyaset, diğerleri Fikir", () => {
  assertEquals(perspektifTopic(["SİYASET", "abd"]), "Siyaset");
  assertEquals(perspektifTopic(["ortadoğu", "Siyaset"]), "Siyaset");
  assertEquals(perspektifTopic(["JEOPOLİTİK", "çin"]), "Siyaset");
  assertEquals(perspektifTopic(["TOPLUM", "yapay zeka"]), "Fikir");
  assertEquals(perspektifTopic([]), "Fikir");
  // "Siyaset" geçen ama başka bir kategori sayılmaz.
  assertEquals(perspektifTopic(["Siyaset Felsefesi"]), "Fikir");
});

Deno.test("Kısmi alıntı izni olan yayınlar görselsiz ve kısa özetli (lisans / izin görselleri kapsamıyor)", () => {
  for (const id of ["perspektif", "fikirturu", "daktilo1984", "sosyalbilimler"]) {
    const s = FEED_SOURCES.find((x) => x.id === id)!;
    assertEquals(s.images, false);
    assertEquals(s.summaryMax, 300);
  }
});

Deno.test("feedToItem: Perspektif görselsiz, konu kategoriden; diğer yayınlar görselli", async () => {
  const perspektif = FEED_SOURCES.find((s) => s.id === "perspektif")!;
  const evrim = FEED_SOURCES.find((s) => s.id === "evrimagaci")!;
  const f = {
    title: "Gazze’de Barışın Adı Var",
    url: "https://perspektif.online/gazze/",
    published: "2026-12-14T23:27:32.000Z",
    summary: "Özet",
    image: "https://perspektif.online/a.jpg",
    categories: ["SİYASET"],
    author: null,
  };
  const p = await feedToItem(perspektif, f);
  assertEquals(p.poster_url, null);
  assertEquals(p.genres, ["Siyaset"]);
  assertEquals(p.original_title, "Perspektif");
  assertEquals((p.metadata as { language: string }).language, "tr");
  // Uzun özet kısaltılır (izin kısmi alıntı).
  const long = await feedToItem(perspektif, { ...f, summary: "a".repeat(600) });
  assertEquals((long.metadata as { overview: string }).overview, "a".repeat(300) + "…");
  const e = await feedToItem(evrim, { ...f, categories: [] });
  assertEquals(e.poster_url, "https://perspektif.online/a.jpg");
  assertEquals(e.genres, ["Bilim"]);
});

Deno.test("essayTopic: konu kategoriden, eşleşme yoksa Fikir", () => {
  assertEquals(essayTopic(["Jeo-politika", "2027"]), "Siyaset");
  assertEquals(essayTopic(["Yazılar", "Dünya"]), "Siyaset");
  assertEquals(essayTopic(["Bilim - Teknoloji", "akademi"]), "Bilim");
  assertEquals(essayTopic(["Toplum"]), "Toplum");
  assertEquals(essayTopic(["Kültür Sanat"]), "Fikir");
});

Deno.test("feedCorner: Türkçe yayından 5, diğerlerinden 3; Project Syndicate çevirileri alınmaz", async () => {
  const rss = (cat: (i: number) => string) =>
    `<rss>${Array.from({ length: 8 }, (_, i) =>
      `<item><title>Yazı ${i}</title><link>https://x.test/${i}</link><category>${cat(i)}</category></item>`).join("")}</rss>`;
  const stub = stubFetch((url) =>
    new Response(rss((i) => (url.host.includes("daktilo") && i < 6 ? "PROJECT SYNDICATE" : "Toplum")))
  );
  try {
    const items = await feedCorner();
    const count = (id: string) => items.filter((i) => i.metadata.feed_source === id).length;
    assertEquals(count("fikirturu"), 5);
    assertEquals(count("quanta"), 3);
    assertEquals(count("daktilo1984"), 2);
  } finally {
    stub.restore();
  }
});

Deno.test("Matematiksel: izin kapağı da kapsıyor; özet 300 karakter, bağlantı kendi sitesi", async () => {
  const src = FEED_SOURCES.find((s) => s.id === "matematiksel")!;
  const item = await feedToItem(src, {
    title: "Asal Sayılar",
    url: "https://www.matematiksel.org/asal/",
    published: "2026-12-30T09:00:00.000Z",
    summary: "a".repeat(600),
    image: "https://www.matematiksel.org/kapak.jpg",
    categories: ["Matematik"],
    author: null,
  });
  assertEquals(item.poster_url, "https://www.matematiksel.org/kapak.jpg");
  assertEquals(item.genres, ["Bilim"]);
  const meta = item.metadata as { overview: string; article_url: string; venue: string };
  assertEquals(meta.overview, "a".repeat(300) + "…");
  assertEquals(meta.article_url, "https://www.matematiksel.org/asal/");
  assertEquals(meta.venue, "Matematiksel");
});

Deno.test("feedCorner: seyrek yayımlayanın eski ve tarihsiz yazıları alınmaz", async () => {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toUTCString();
  const rss = `<rss>${[`<pubDate>${day(5)}</pubDate>`, `<pubDate>${day(200)}</pubDate>`, ""]
    .map((d, i) => `<item><title>Yazı ${i}</title><link>https://x.test/${i}</link>${d}</item>`).join("")}</rss>`;
  const stub = stubFetch(() => new Response(rss));
  try {
    const items = await feedCorner();
    const of = (id: string) => items.filter((i) => i.metadata.feed_source === id).map((i) => i.title);
    assertEquals(of("sosyalbilimler"), ["Yazı 0"]);
    assertEquals(of("matematiksel").length, 3);
  } finally {
    stub.restore();
  }
});

Deno.test("feedCorner: her konunun ilk 5 yazısında en az 3 yayın var", async () => {
  const rss = (p: string) =>
    `<rss>${Array.from({ length: 8 }, (_, i) => `<item><title>Yazı ${i}</title><link>https://x.test/${p}${i}</link><pubDate>${new Date().toUTCString()}</pubDate></item>`).join("")}</rss>`;
  const stub = stubFetch((url) => new Response(rss(url.host)));
  try {
    const items = await feedCorner();
    for (const topic of new Set(items.map((i) => i.genres![0]))) {
      const shown = items.filter((i) => i.genres![0] === topic).slice(0, 5);
      assertEquals(new Set(shown.map((i) => i.metadata.feed_source)).size >= 3, true, topic);
    }
    assertEquals(new Set(items.map((i) => i.genres![0])), new Set(["Bilim", "Fikir"]));
  } finally {
    stub.restore();
  }
});
