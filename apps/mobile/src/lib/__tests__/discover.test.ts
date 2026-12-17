import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  discover,
  discoverSupports,
  loadSavedProviders,
  normalizeDiscover,
  saveProviders,
  discoverCountries,
  loadSavedType,
  saveType,
} from "@/lib/discover";
import { supabase } from "@/lib/supabase";

jest.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: jest.fn() } } }));

describe("discoverSupports", () => {
  it("puan yalnızca puanı tutulan türlerde", () => {
    for (const t of ["movie", "tv", "anime", "manga", "novel", "game", "book"] as const)
      expect(discoverSupports(t).rating).toBe(true);
    for (const t of ["music", "podcast", "article", "comic", "audiobook", "youtube"] as const)
      expect(discoverSupports(t).rating).toBe(false);
  });

  it("podcastte yıl var (başlangıç yılı), puan yok", () => {
    expect(discoverSupports("podcast")).toEqual({
      rating: false,
      year: true,
      country: false,
      providers: false,
      language: false,
    });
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

describe("ülke ve platform", () => {
  const invoke = supabase.functions.invoke as jest.Mock;
  const base = { genres: [], years: "all" as const, minRating: 0, sort: "popular" as const, page: 1 };
  beforeEach(() => invoke.mockReset().mockResolvedValue({ data: { results: [], genreOptions: [], hasMore: false } }));

  it("film / dizide ülke ve platform gönderilir; platform seçenekleri yoksa boş liste", async () => {
    const r = await discover({ ...base, type: "tv", country: "KR", providers: [8, 119] });
    expect(invoke.mock.calls[0][1].body).toEqual(
      expect.objectContaining({ type: "tv", country: "KR", providers: [8, 119] }),
    );
    expect(r.providerOptions).toEqual([]);
  });

  it("animede ülke (AniList'in ayırabildiği) gönderilir, platform gönderilmez", async () => {
    await discover({ ...base, type: "anime", country: "KR", providers: [8] });
    const body = invoke.mock.calls[0][1].body;
    expect(body.country).toBe("KR");
    expect(body.providers).toBeUndefined();
  });

  it("türün sunmadığı ülke gönderilmez (mangada Türkiye, müzikte hiçbiri)", async () => {
    await discover({ ...base, type: "manga", country: "TR" });
    expect(invoke.mock.calls[0][1].body).not.toHaveProperty("country");
    await discover({ ...base, type: "music", country: "KR" });
    expect(invoke.mock.calls[1][1].body).not.toHaveProperty("country");
  });

  it("makalede ve kitapta dil gönderilir, diğer türlerde gönderilmez", async () => {
    await discover({ ...base, type: "article", language: "tr" });
    expect(invoke.mock.calls[0][1].body.language).toBe("tr");
    await discover({ ...base, type: "book", language: "tr" });
    expect(invoke.mock.calls[1][1].body.language).toBe("tr");
    await discover({ ...base, type: "music", language: "tr" });
    expect(invoke.mock.calls[2][1].body).not.toHaveProperty("language");
  });

  it("türe göre ülke listesi", () => {
    expect(discoverCountries("tv")).toContain("IN");
    expect(discoverCountries("manga")).toEqual(["JP", "KR", "CN", "TW"]);
    expect(discoverCountries("music")).toEqual([]);
  });

  it("seçilmemişse gönderilmez", async () => {
    await discover({ ...base, type: "movie", country: null, providers: [] });
    const body = invoke.mock.calls[0][1].body;
    expect(body).not.toHaveProperty("country");
    expect(body).not.toHaveProperty("providers");
  });

  it("son bakılan tür hatırlanır; gizli / geçersiz tür yok sayılır", async () => {
    await AsyncStorage.clear();
    expect(await loadSavedType(["movie", "manga"])).toBeNull();
    await saveType("manga");
    expect(await loadSavedType(["movie", "manga"])).toBe("manga");
    expect(await loadSavedType(["movie", "tv"])).toBeNull();
  });

  it("seçilen platformlar telefonda hatırlanır", async () => {
    await AsyncStorage.clear();
    expect(await loadSavedProviders()).toEqual([]);
    await saveProviders([8, 337]);
    expect(await loadSavedProviders()).toEqual([8, 337]);
  });
});
