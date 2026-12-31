import { assertEquals } from "jsr:@std/assert@1";
import { coverCaption, freeCredit } from "./feed-images.ts";
import { feedToItem, FEED_SOURCES } from "./feeds.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

const IMG = "https://sarkac.org/wp-content/uploads/2026/12/kapak-1024x682.jpg";
const page = (caption: string, file = "kapak-696x463.jpg") =>
  `<div class="td-post-featured-image"><figure><img src="https://sarkac.org/${file}">${
    caption ? `<figcaption class="wp-caption-text">${caption}</figcaption>` : ""
  }</figure></div><figure><figcaption>Fotoğraf: Başkası</figcaption></figure>`;

Deno.test("coverCaption: yalnızca kapağın kendi notu; başka görselin notu sayılmaz", () => {
  assertEquals(coverCaption(page("Bulutsu (<b>Fotoğraf</b>: Alp Akoğlu)"), IMG), "Bulutsu ( Fotoğraf : Alp Akoğlu)");
  assertEquals(coverCaption(page(""), IMG), null);
  assertEquals(coverCaption(page("Fotoğraf: Alp Akoğlu", "baska-696x463.jpg"), IMG), null);
  assertEquals(coverCaption("<p>kapak yok</p>", IMG), null);
});

Deno.test("freeCredit: yazarın kendi fotoğrafı ve yapay zekâ görseli gösterilir", () => {
  assertEquals(freeCredit("Kuzey Amerika bulutsusu (Fotoğraf: Alp Akoğlu)", "Alp Akoğlu", IMG), "Alp Akoğlu");
  assertEquals(freeCredit("Gemini ile üretilmiştir.", "Alp Eden", IMG), "Gemini ile üretildi");
  assertEquals(freeCredit("Claude ile üretildi. CC0", null, IMG), "Claude ile üretildi");
});

Deno.test("freeCredit: stok, izinli, başkasının ya da belirsiz görsel gösterilmez", () => {
  const no = (caption: string, author: string | null = "Alp Akoğlu", image = IMG) =>
    assertEquals(freeCredit(caption, author, image), null, caption);
  no("Shutterstock");
  no("Fotoğraf: Alp Akoğlu", "Alp Akoğlu", "https://sarkac.org/shutterstock-123-1024x683.jpg");
  no("Fotoğraf: Alp Akoğlu, müzenin izniyle");
  no("Fotoğraf: Rich Blatchly");
  no("Fotoğraf: Gruban / Wikimedia Commons");
  no("Sağda (Fotoğraf: Alp Akoğlu), solda (Fotoğraf: Rich Blatchly)");
  no("Arka plan nobelprize.org, ön plan Claude ile üretildi");
  no("Gökyüzü haritası");
  no("Fotoğraf: Alp Akoğlu", null);
});

Deno.test("Sarkaç: hakkı belli kapak kaynağıyla gelir; sayfa açılmazsa ya da stoksa görselsiz", async () => {
  const src = FEED_SOURCES.find((s) => s.id === "sarkac")!;
  const f = {
    title: "Gökyüzü",
    url: "https://sarkac.org/2026/12/gokyuzu/",
    published: "2026-12-30T00:00:00.000Z",
    summary: "Özet",
    image: IMG,
    categories: [],
    author: "Alp Akoğlu",
  };
  const load = async (res: () => Response) => {
    const stub = stubFetch(res);
    try {
      const item = await feedToItem(src, f);
      return [item.poster_url, (item.metadata as { overview: string }).overview];
    } finally {
      stub.restore();
    }
  };
  assertEquals(await load(() => new Response(page("Fotoğraf: Alp Akoğlu"))), [IMG, "Özet\n\nGörsel: Alp Akoğlu"]);
  assertEquals(await load(() => new Response(page("Shutterstock"))), [null, "Özet"]);
  assertEquals(await load(() => new Response("", { status: 500 })), [null, "Özet"]);
});
