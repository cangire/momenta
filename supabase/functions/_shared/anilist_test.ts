import { assertEquals } from "jsr:@std/assert@1";
import { anilistCountryOptions, anilistDiscoverVars, readTypeOf, toAnilistItem, type AnilistMedia } from "./anilist.ts";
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
