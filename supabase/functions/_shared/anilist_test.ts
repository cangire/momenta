import { assertEquals } from "jsr:@std/assert@1";
import {
  getAnilistDetail,
  anilistCountryOptions,
  anilistDiscoverVars,
  anilistUpcoming,
  readTypeOf,
  toAnilistItem,
  type AnilistMedia,
} from "./anilist.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

const base: AnilistMedia = {
  id: 105398,
  type: "MANGA",
  title: { romaji: "Na Honjaman Level Up", english: "Solo Leveling", native: "나 혼자만 레벨업" },
  format: "MANGA",
  status: "FINISHED",
  chapters: 201,
  volumes: 14,
  countryOfOrigin: "KR",
  seasonYear: null,
  startDate: { year: 2018, month: 3, day: 4 },
  coverImage: { large: "https://example.com/c.jpg" },
  genres: ["Action", "Fantasy", "Unknown"],
  averageScore: 84,
  popularity: 250000,
  episodes: null,
  staff: {
    edges: [
      { role: "Art", node: { name: { full: "Seong-Rak Jang" } } },
      { role: "Original Story", node: { name: { full: "Chu-Gong" } } },
      { role: "Story & Art (Ch 1-3)", node: { name: { full: "Seong-Rak Jang" } } },
      { role: "Editing", node: { name: { full: "Editör" } } },
    ],
  },
};

Deno.test("readTypeOf: NOVEL novel, diğer biçimler manga", () => {
  assertEquals(readTypeOf("NOVEL"), "novel");
  assertEquals(readTypeOf("MANGA"), "manga");
  assertEquals(readTypeOf("ONE_SHOT"), "manga");
  assertEquals(readTypeOf(null), "manga");
});

Deno.test("toAnilistItem: Kore mangası manhwa olarak, yazar / çizer rolleriyle", () => {
  const item = toAnilistItem(base);
  assertEquals(item.type, "manga");
  assertEquals(item.external_id, "manga:105398");
  assertEquals(item.title, "Solo Leveling");
  assertEquals(item.year, 2018);
  assertEquals(item.genres, ["Aksiyon", "Fantastik"]);
  assertEquals(item.metadata.read_format, "manhwa");
  assertEquals(item.metadata.publish_status, "finished");
  assertEquals(item.metadata.chapters, 201);
  assertEquals(item.metadata.volumes, 14);
  // Aynı kişi bir kez; editör gibi roller atlanır.
  assertEquals(item.metadata.staff, [
    { name: "Seong-Rak Jang", role: "Çizer" },
    { name: "Chu-Gong", role: "Orijinal eser" },
  ]);
  assertEquals(item.metadata.authors, ["Seong-Rak Jang", "Chu-Gong"]);
  assertEquals("release_date" in item.metadata, false);
});

Deno.test("toAnilistItem: henüz başlamamış novel başlangıç gününü taşır", () => {
  const item = toAnilistItem({
    ...base,
    id: 1,
    format: "NOVEL",
    countryOfOrigin: "JP",
    status: "NOT_YET_RELEASED",
    startDate: { year: 2027, month: 1, day: 9 },
  });
  assertEquals(item.type, "novel");
  assertEquals(item.external_id, "novel:1");
  assertEquals(item.metadata.read_format, "novel");
  assertEquals(item.metadata.release_date, "2027-01-09");
});

Deno.test("toAnilistItem: anime eşlemesi değişmedi", () => {
  const item = toAnilistItem({ ...base, type: "ANIME", format: "TV", episodes: 12, seasonYear: 2024 });
  assertEquals(item.type, "anime");
  assertEquals(item.external_id, "anime:105398");
  assertEquals(item.metadata.tmdb_type, "tv");
  assertEquals(item.metadata.episodes, 12);
});

const discoverP = { genres: [], yearFrom: null, yearTo: null, minRating: 0, sort: "popular", page: 1 };

Deno.test("anilistDiscoverVars: ülke yalnızca AniList'in ayırabildikleri (JP, KR, CN, TW)", () => {
  assertEquals(anilistDiscoverVars("manga", { ...discoverP, country: "KR" }).country, "KR");
  assertEquals(anilistDiscoverVars("manga", { ...discoverP, country: "IN" }).country, undefined);
  assertEquals(anilistDiscoverVars("anime", discoverP).country, undefined);
});

Deno.test("anilistCountryOptions: sonucu olmayan ülke çıkmaz", async () => {
  const stub = stubFetch((_url, body) => {
    const country = JSON.parse(body).variables.country;
    return { data: { Page: { media: country === "TW" ? [] : [{ id: 1 }] } } };
  });
  try {
    assertEquals(await anilistCountryOptions("novel", { ...discoverP, genres: ["Korku"] }), ["JP", "KR", "CN"]);
    assertEquals(stub.calls.length, 4);
  } finally {
    stub.restore();
  }
});

Deno.test(
  "anilistUpcoming: manga / novel henüz başlamamışlar; tarih release_date ya da release_label; bayatlar elenir",
  async () => {
    const media = (id: number, startDate: Record<string, number | null>, format = "MANGA") => ({
      id,
      type: "MANGA",
      format,
      title: { romaji: `M${id}`, english: null, native: null },
      status: "NOT_YET_RELEASED",
      chapters: null,
      volumes: null,
      countryOfOrigin: "JP",
      startDate,
      coverImage: { large: "https://x/c.jpg" },
      genres: ["Action"],
      averageScore: null,
      popularity: 100,
      staff: { edges: [] },
    });
    const stub = stubFetch((_url, body) => {
      const v = JSON.parse(body).variables;
      assertEquals(v, { type: "MANGA", formats: v.formats });
      return {
        data: {
          Page: {
            media:
              v.formats[0] === "NOVEL"
                ? [media(3, { year: 2027, month: null, day: null }, "NOVEL")]
                : [
                    media(1, { year: 2027, month: 2, day: 5 }),
                    media(2, { year: 2027, month: 3, day: null }),
                    media(4, { year: 2020, month: null, day: null }),
                  ],
          },
        },
      };
    });
    try {
      const manga = await anilistUpcoming("manga");
      assertEquals(
        manga.map((i) => [i.type, i.metadata.release_date ?? null, i.metadata.release_label ?? null]),
        [
          ["manga", "2027-02-05", null],
          ["manga", null, "3/2027"],
        ],
      );
      const novel = await anilistUpcoming("novel");
      assertEquals([novel[0].type, novel[0].metadata.release_label], ["novel", "2027"]);
      assertEquals(JSON.parse(stub.calls[0].body).variables.formats, ["MANGA", "ONE_SHOT"]);
    } finally {
      stub.restore();
    }
  },
);

Deno.test("getAnilistDetail: yayınlanan son bölüm sıradakinden bir önceki; bitmişte toplam", async () => {
  const base = {
    id: 1, title: { romaji: "A" }, genres: [], externalLinks: [], characters: { edges: [] }, staff: { edges: [] }, episodes: 12,
  };
  let extra: Record<string, unknown> = {
    status: "RELEASING",
    nextAiringEpisode: { airingAt: Date.parse("2026-12-28T15:00:00Z") / 1000, episode: 6 },
  };
  const stub = stubFetch(() => ({ data: { Media: { ...base, ...extra } } }));
  try {
    assertEquals((await getAnilistDetail(1)).aired, {
      last: { season: 1, episode: 5 },
      next: { season: 1, episode: 6, date: "2026-12-28" },
    });
    extra = { status: "FINISHED", nextAiringEpisode: null };
    assertEquals((await getAnilistDetail(1)).aired, { last: { season: 1, episode: 12 }, next: null });
    extra = { status: "HIATUS", nextAiringEpisode: null };
    assertEquals((await getAnilistDetail(1)).aired, null);
  } finally {
    stub.restore();
  }
});
