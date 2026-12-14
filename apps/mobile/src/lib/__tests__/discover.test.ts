import { discoverSupports, normalizeDiscover } from "@/lib/discover";

jest.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: jest.fn() } } }));

describe("discoverSupports", () => {
  it("puan yalnızca puanı tutulan türlerde", () => {
    for (const t of ["movie", "tv", "anime", "manga", "novel", "game", "book"] as const)
      expect(discoverSupports(t).rating).toBe(true);
    for (const t of ["music", "podcast", "article", "comic", "audiobook", "youtube"] as const)
      expect(discoverSupports(t).rating).toBe(false);
  });

  it("podcastte yıl var (başlangıç yılı), puan yok", () => {
    expect(discoverSupports("podcast")).toEqual({ rating: false, year: true });
    expect(discoverSupports("music").year).toBe(true);
  });
});

describe("normalizeDiscover", () => {
  it("müzikte puan filtresi ve puan sıralaması varsayılana döner", () => {
    expect(normalizeDiscover({ type: "music", years: "2020", minRating: 8, sort: "rating" })).toEqual({
      type: "music",
      years: "2020",
      minRating: 0,
      sort: "popular",
    });
  });

  it("podcastte yıl ve en yeni kalır, puan sıralaması kalkar", () => {
    expect(normalizeDiscover({ type: "podcast", years: "2010", minRating: 7, sort: "newest" })).toEqual({
      type: "podcast",
      years: "2010",
      minRating: 0,
      sort: "newest",
    });
    expect(normalizeDiscover({ type: "podcast", years: "all", minRating: 0, sort: "rating" }).sort).toBe("popular");
  });

  it("filmde seçimler aynen kalır", () => {
    const q = { type: "movie" as const, years: "2000" as const, minRating: 7, sort: "rating" as const };
    expect(normalizeDiscover(q)).toEqual(q);
  });
});
