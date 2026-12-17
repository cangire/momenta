import { busiestMonth, getYearSummary, hoursOf, seasonYear, summaryText, type YearSummary } from "@/lib/year-summary";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { supabase } = require("@/lib/supabase");

const sample: YearSummary = {
  year: 2026,
  total: 3,
  minutes: 1500,
  avg_rating: 8.5,
  by_type: [
    { type: "movie", count: 2, minutes: 220 },
    { type: "game", count: 1, minutes: 1280 },
  ],
  top_genres: [{ genre: "Drama", count: 2 }],
  top_rated: [{ id: "m1", type: "movie", title: "Dune", poster_url: null, rating: 9 }],
  months: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2, 0],
  first: { id: "m1", type: "movie", title: "Dune", poster_url: null, at: "2026-03-01" },
  last: { id: "g1", type: "game", title: "Hades", poster_url: null, at: "2026-11-20" },
  reviews: 4,
  lists: 1,
};

describe("seasonYear", () => {
  it("Aralık'ta o yıl, 1–15 Ocak'ta geçen yıl, diğer zamanlarda null", () => {
    expect(seasonYear(new Date(2026, 11, 1))).toBe(2026);
    expect(seasonYear(new Date(2026, 11, 31))).toBe(2026);
    expect(seasonYear(new Date(2027, 0, 15))).toBe(2026);
    expect(seasonYear(new Date(2027, 0, 16))).toBeNull();
    expect(seasonYear(new Date(2026, 6, 1))).toBeNull();
  });
});

it("busiestMonth: en çok olan ay; hiç yoksa null; eşitlikte ilki", () => {
  expect(busiestMonth(sample.months)).toBe(10);
  expect(busiestMonth(new Array(12).fill(0))).toBeNull();
  expect(busiestMonth([1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(0);
});

it("hoursOf: dakikayı saate yuvarlar", () => {
  expect(hoursOf(1500)).toBe(25);
  expect(hoursOf(20)).toBe(0);
});

it("summaryText: türler, saat, türler, favori ve site (paylaşan kendisi: birinci tekil)", () => {
  const text = summaryText(sample, (g) => `[${g}]`);
  expect(text).toContain("2026");
  expect(text).toContain("2 film izledim");
  expect(text).toContain("1 oyun oynadım");
  expect(text).not.toContain("izledin");
  expect(text).toContain("25");
  expect(text).toContain("[Drama]");
  expect(text).toContain("Dune");
  expect(text).toContain("mymomenta.app");
});

it("summaryText uygulama içinde: site adresi yerine okuyana kendi özetinin yeri", () => {
  const text = summaryText(sample, (g) => g, { inApp: true });
  expect(text).not.toContain("mymomenta.app");
  expect(text).toContain("ana sayfadan");
  expect(text).toContain("2 film izledim");
});

it("getYearSummary: RPC'yi yılla çağırır, hatada fırlatır", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: sample, error: null });
  await expect(getYearSummary(2026)).resolves.toEqual(sample);
  expect(supabase.rpc).toHaveBeenCalledWith("my_year_summary", { p_year: 2026 });
  supabase.rpc.mockResolvedValueOnce({ data: null, error: new Error("x") });
  await expect(getYearSummary(2026)).rejects.toThrow("x");
});
