import { assertEquals } from "jsr:@std/assert@1";
import { podcastStartYear } from "./itunes.ts";

const feed = (dates: string[]) =>
  `<rss><channel><title>P</title>${dates.map((d) => `<item><title>B</title><pubDate>${d}</pubDate></item>`).join("")}</channel></rss>`;
const now = new Date("2026-12-14T00:00:00Z");

Deno.test("en eski bölümün yılı", () => {
  assertEquals(
    podcastStartYear(
      feed(["Mon, 01 Dec 2025 08:00:00 GMT", "Tue, 10 Jun 2019 04:00:00 GMT", "Sat, 01 Jan 2022 00:00:00 +0300"]),
      3,
      now,
    ),
    2019,
  );
});

Deno.test("akış eksikse (yalnızca son bölümler) yıl bilinmiyor", () => {
  assertEquals(
    podcastStartYear(feed(["Mon, 01 Dec 2025 08:00:00 GMT", "Mon, 01 Sep 2025 08:00:00 GMT"]), 300, now),
    null,
  );
});

Deno.test("toplam bilinmiyorsa akıştakine güvenilir; tarih yoksa / bozuksa null", () => {
  assertEquals(podcastStartYear(feed(["Wed, 05 Mar 2014 10:00:00 GMT"]), null, now), 2014);
  assertEquals(podcastStartYear(feed(["bozuk"]), null, now), null);
  assertEquals(podcastStartYear("<rss><channel></channel></rss>", null, now), null);
});

Deno.test("anlamsız yıllar atılır", () => {
  assertEquals(podcastStartYear(feed(["Thu, 01 Jan 1970 00:00:00 GMT"]), null, now), null);
  assertEquals(podcastStartYear(feed(["Fri, 01 Jan 2049 00:00:00 GMT"]), null, now), null);
});
