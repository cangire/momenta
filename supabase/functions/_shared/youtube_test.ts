import { assertEquals } from "jsr:@std/assert@1";
import { channelItem, handleGuess, handleScore, parseChannelRss, playlistItem, ytTopicGenres } from "./youtube.ts";
import { podcastEvents } from "./episodes.ts";

const RSS = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
 <title>Kanal</title>
 <entry>
  <id>yt:video:abc123DEF45</id>
  <yt:videoId>abc123DEF45</yt:videoId>
  <title>Bölüm 3 &amp; final</title>
  <published>2026-11-28T18:00:00+00:00</published>
  <media:group><media:thumbnail url="https://i1.ytimg.com/vi/abc123DEF45/hqdefault.jpg" width="480" height="360"/></media:group>
 </entry>
 <entry>
  <yt:videoId>zzz999YYY88</yt:videoId>
  <title>Bölüm 2</title>
  <published>2026-11-21T18:00:00+00:00</published>
 </entry>
</feed>`;

Deno.test("parseChannelRss: videolar, başlık çözme, yedek küçük resim", () => {
  const v = parseChannelRss(RSS);
  assertEquals(v.length, 2);
  assertEquals(v[0], {
    id: "abc123DEF45",
    title: "Bölüm 3 & final",
    date: "2026-11-28T18:00:00+00:00",
    thumbUrl: "https://i1.ytimg.com/vi/abc123DEF45/hqdefault.jpg",
  });
  assertEquals(v[1].thumbUrl, "https://i.ytimg.com/vi/zzz999YYY88/hqdefault.jpg");
});

Deno.test("handleGuess: Türkçe ad → kullanıcı adı denemesi", () => {
  assertEquals(handleGuess("Barış Özcan"), "barisozcan");
  assertEquals(handleGuess("@Kurzgesagt"), "kurzgesagt");
  assertEquals(handleGuess("ab"), null);
});

Deno.test("channelItem / playlistItem: katalog kaydı", () => {
  const c = channelItem({
    id: "UCsXVk37bltHxD1rDPwtNM8Q",
    snippet: { title: "Kurzgesagt", customUrl: "@kurzgesagt", publishedAt: "2013-07-09T00:00:00Z" },
    statistics: { subscriberCount: "24000000", videoCount: "220" },
  });
  assertEquals(c.external_id, "ytc:UCsXVk37bltHxD1rDPwtNM8Q");
  assertEquals(c.metadata.url, "https://www.youtube.com/@kurzgesagt");
  assertEquals(c.metadata.subscribers, 24000000);
  assertEquals(c.metadata.video_count, 220);
  const p = playlistItem({
    id: "PL123",
    snippet: { title: "Seri", channelId: "UCx", channelTitle: "Kanal" },
    contentDetails: { itemCount: 12 },
  });
  assertEquals(p.external_id, "ytp:PL123");
  assertEquals(p.metadata.item_count, 12);
  assertEquals(p.metadata.url, "https://www.youtube.com/playlist?list=PL123");
});

Deno.test("podcastEvents: YouTube kanalında 'Yeni video' etiketleri", () => {
  const vids = [0, 7, 14, 21].map((d) => ({
    title: `V${d}`,
    date: new Date(Date.UTC(2026, 10, 9 + d)).toISOString(),
  }));
  const ev = podcastEvents(vids, "2026-11-30", "video");
  assertEquals(ev[0].label, "Yeni video: V21");
  assertEquals(ev[1].label.startsWith("Yeni video bekleniyor · "), true);
});

Deno.test("isoSeconds: YouTube süreleri", async () => {
  const { isoSeconds } = await import("./youtube.ts");
  const { assertEquals } = await import("jsr:@std/assert@1");
  assertEquals(isoSeconds("PT1M30S"), 90);
  assertEquals(isoSeconds("PT45S"), 45);
  assertEquals(isoSeconds("PT1H2M3S"), 3723);
  assertEquals(isoSeconds("P1D"), 0);
});

Deno.test("isSpoilerTitle: spoiler olabilecek sahne başlıkları", async () => {
  const { isSpoilerTitle } = await import("./youtube.ts");
  const { assertEquals } = await import("jsr:@std/assert@1");
  assertEquals(isSpoilerTitle("The Rings of Power Episode 8 Ending"), true);
  assertEquals(isSpoilerTitle("Ned Stark'ın ölümü"), true);
  assertEquals(isSpoilerTitle("Season Finale Scene"), true);
  assertEquals(isSpoilerTitle("Game of Thrones - Khaleesi'nin Karizması"), false);
  assertEquals(isSpoilerTitle("Aemond taunts his nephews"), false);
});

Deno.test("handleScore: adı birebir tutan büyük kanal en üste, küçük kanal ve kısmi eşleşme değil", () => {
  const ch = (title: string, subs: string) =>
    channelItem({
      id: "UCx",
      snippet: { title, customUrl: "@x", publishedAt: "2013-01-01T00:00:00Z" },
      statistics: { subscriberCount: subs, videoCount: "10" },
    });
  // Hayalhanem: 3 milyon abone, ad = arama → sanatçı adı aynı olan şarkıların (4) önüne geçer.
  assertEquals(handleScore(ch("Hayalhanem", "3000000"), "hayalhanem"), 4.5);
  // Küçük kanal: film / dizi / kitabın önüne geçmesin.
  const small = handleScore(ch("Dune", "800"), "Dune");
  assertEquals(small >= 2 && small < 4, true);
  // Kullanıcı adı tuttu ama ad farklı: güçlü eşleşme, en üst değil.
  assertEquals(handleScore(ch("Barış Özcan Official", "5000000"), "Barış Özcan") < 4, true);
});

Deno.test("ytTopicGenres: YouTube konuları → Türkçe tür; genel konu özel olan varken düşer", () => {
  const w = (s: string) => `https://en.wikipedia.org/wiki/${s}`;
  assertEquals(ytTopicGenres([w("Video_game_culture"), w("Role-playing_video_game"), w("Entertainment")]), [
    "Oyun",
    "Rol Yapma",
  ]);
  assertEquals(ytTopicGenres([w("Lifestyle_(sociology)"), w("Food")]), ["Yemek"]);
  // Yalnızca genel konu varsa o kalır.
  assertEquals(ytTopicGenres([w("Entertainment")]), ["Eğlence"]);
  assertEquals(ytTopicGenres([w("Hip_hop_music"), w("Music")]), ["Hip-Hop", "Müzik"]);
  assertEquals(ytTopicGenres([w("Bilinmeyen_konu")]), []);
  assertEquals(ytTopicGenres(undefined), []);
});

Deno.test("channelItem: konu kategorilerinden tür", () => {
  const c = channelItem({
    id: "UCx",
    snippet: { title: "K", customUrl: "@k" },
    topicDetails: { topicCategories: ["https://en.wikipedia.org/wiki/Technology"] },
  });
  assertEquals(c.genres, ["Teknoloji"]);
});
