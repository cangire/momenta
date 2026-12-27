import { assertEquals } from "jsr:@std/assert@1";
import { linkRows } from "../media-detail/availability.ts";
import type { Media } from "../media-detail/common.ts";
import { catalogColumns, mergeMeta, pickGenres } from "../media-detail/merge.ts";
import type { Sources } from "../media-detail/sources.ts";

const sources = (p: Record<string, unknown> = {}) =>
  ({
    tmdb: null,
    anilist: null,
    anilistId: null,
    steam: null,
    steamReviews: null,
    igdbDetail: null,
    book: null,
    article: null,
    music: null,
    podcast: null,
    audiobook: null,
    comic: null,
    comicApple: null,
    ytDetail: null,
    ytFresh: null,
    ytChannelGenres: [],
    ...p,
  }) as unknown as Sources;
const game: Media = {
  id: "m",
  type: "game",
  title: "Oyun",
  original_title: null,
  year: 2018,
  poster_url: "p",
  genres: ["Eski"],
};

Deno.test("pickGenres: konusu dolu ilk kaynak; yoksa kayıtlı", () => {
  assertEquals(pickGenres(["Eski"], sources({ igdbDetail: { genres: [] }, steam: { genres: ["Aksiyon"] } })), [
    "Aksiyon",
  ]);
  assertEquals(pickGenres(["Eski"], sources()), ["Eski"]);
});

Deno.test("mergeMeta: oyunda Türkçe Steam özeti önce gelir, kaynağı olmayan alan korunur", () => {
  const meta = mergeMeta(
    game,
    { overview: "kayıtlı", steam_appid: 6, reel_videos: [1] },
    sources({ steam: { overview: "Steam özeti", score: 80 }, igdbDetail: { overview: "IGDB", platforms: ["PS5"] } }),
  );
  assertEquals([meta.overview, meta.platforms, meta.reel_videos], ["Steam özeti", ["PS5"], [1]]);
  assertEquals(mergeMeta(game, { overview: "kayıtlı" }, sources()).overview, "kayıtlı");
});

Deno.test("catalogColumns: TMDB'de kapak ve yıl değişmez, yalnızca AniList'te olan ondan alır", () => {
  assertEquals(catalogColumns(game, sources({ tmdb: {} })), {});
  const anilist = { title: "Ad", originalTitle: "名", year: 2020, posterUrl: "a" };
  assertEquals(catalogColumns(game, sources({ anilist })), {
    title: "Ad",
    original_title: "名",
    poster_url: "a",
    year: 2020,
  });
});

Deno.test("linkRows: sıra korunur, bağlantının kendi türü önce gelir", () => {
  const rows = linkRows(
    "m",
    "TR",
    [
      { provider: "A", url: "a", kind: "free" },
      { provider: "B", url: null },
    ],
    "store",
  );
  assertEquals(
    rows.map((r) => [r.provider, r.kind, r.display_priority]),
    [
      ["A", "free", 0],
      ["B", "store", 1],
    ],
  );
});

Deno.test("mergeMeta: podcastin son bölüm tarihi tazelenir, kaynak yanıt vermezse kayıtlı kalır", () => {
  const show = { ...game, type: "podcast" } as Media;
  const old = { last_episode_at: "2026-10-01T00:00:00Z" };
  const fresh = sources({ podcast: { episodes: [], lastEpisodeAt: "2026-12-16T00:00:00Z" } });
  assertEquals(mergeMeta(show, old, fresh).last_episode_at, "2026-12-16T00:00:00Z");
  assertEquals(mergeMeta(show, old, sources()).last_episode_at, old.last_episode_at);
});
