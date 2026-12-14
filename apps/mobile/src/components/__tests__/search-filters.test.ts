import type { SearchResult } from "@momenta/shared";

import {
  applyFilters,
  effectiveFilters,
  filterOptions,
  hasFilterOptions,
  NO_FILTERS,
} from "@/components/search-filters";
import { sortOptions, sortResults } from "@/components/search/helpers";

const item = (over: Partial<SearchResult>): SearchResult =>
  ({
    id: "x",
    type: "movie",
    title: "T",
    originalTitle: null,
    year: null,
    posterUrl: null,
    genres: [],
    ...over,
  }) as SearchResult;

const music = [item({ id: "m1", type: "music", year: 2021 }), item({ id: "m2", type: "music", year: 1995 })];
const podcasts = [item({ id: "p1", type: "podcast" }), item({ id: "p2", type: "podcast" })];
const movies = [
  item({ id: "f1", year: 2023, voteAverage: 7.4, voteCount: 900 }),
  item({ id: "f2", year: 2012, voteAverage: 6.5, voteCount: 50 }),
];

describe("filterOptions", () => {
  it("müzikte puan seçeneği yok, yalnızca sonuçlarda geçen on yıllar var", () => {
    const o = filterOptions(music);
    expect(o.ratings).toEqual([0]);
    expect(o.years).toEqual(["all", "2020", "1990"]);
  });

  it("podcastte yıl da puan da yok", () => {
    const o = filterOptions(podcasts);
    expect(o).toEqual({ years: ["all"], ratings: [0] });
    expect(hasFilterOptions([], [], o)).toBe(false);
    expect(hasFilterOptions(["Comedy"], [], o)).toBe(true);
  });

  it("filmde yalnızca karşılığı olan puan eşikleri", () => {
    expect(filterOptions(movies).ratings).toEqual([0, 6, 7]);
  });

  it("az oylu puan eşik sayılmaz", () => {
    expect(filterOptions([item({ voteAverage: 9.5, voteCount: 2 })]).ratings).toEqual([0]);
  });
});

describe("effectiveFilters", () => {
  it("karşılığı olmayan puan ve yıl seçimi yok sayılır, sonuç boş dönmez", () => {
    const f = { ...NO_FILTERS, minRating: 8, years: "2000" as const };
    const active = effectiveFilters(f, filterOptions(music));
    expect(active).toEqual({ ...f, minRating: 0, years: "all" });
    expect(applyFilters(music, active)).toHaveLength(2);
  });

  it("karşılığı olan seçim korunur, olmayan eşik (8+) yok sayılır", () => {
    expect(effectiveFilters({ ...NO_FILTERS, minRating: 8 }, filterOptions(movies)).minRating).toBe(0);
    const f = { ...NO_FILTERS, minRating: 7 };
    const active = effectiveFilters(f, filterOptions(movies));
    expect(active).toBe(f);
    expect(applyFilters(movies, active).map((r) => r.id)).toEqual(["f1"]);
  });
});

describe("sortOptions", () => {
  it("müzikte puana göre sıralama yok, podcastte yıla göre de yok", () => {
    expect(sortOptions(music)).toEqual(["relevance", "newest"]);
    expect(sortOptions(podcasts)).toEqual(["relevance"]);
    expect(sortOptions(movies)).toEqual(["relevance", "rating", "newest"]);
  });
});

describe("atıf sıralaması", () => {
  const articles = [
    item({ id: "a1", type: "article", year: 2020, citations: 12 }),
    item({ id: "a2", type: "article", year: 2024, citations: null }),
    item({ id: "a3", type: "article", year: 2018, citations: 950 }),
  ];

  it("atıf verisi olan makalelerde 'En çok atıf' seçeneği var", () => {
    expect(sortOptions(articles)).toEqual(["relevance", "newest", "citations"]);
    expect(sortOptions(music)).not.toContain("citations");
  });

  it("çok atıf alan önce, atıfsız sona", () => {
    expect(sortResults(articles, "citations").map((r) => r.id)).toEqual(["a3", "a1", "a2"]);
  });
});
