import { assertEquals } from "jsr:@std/assert@1";
import { mergeLanes, parseFeed } from "./feeds.ts";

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
