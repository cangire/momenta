import { GENRE_SECTIONS, genreSections, getMyGenres, picksOf, saveMyGenres, selectedOf } from "@/lib/genre-picks";
import { genreLabel } from "@/lib/genres";
import * as i18n from "@/lib/i18n";

const mockRpc = jest.fn((_name: string, _args: unknown) => Promise.resolve({ error: null as Error | null }));
const mockEq = jest.fn((_col: string, _v: string) =>
  Promise.resolve({ data: [{ type: "movie", genre: "Korku" }], error: null }),
);
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: (name: string, args: unknown) => mockRpc(name, args),
    from: () => ({ select: () => ({ eq: (c: string, v: string) => mockEq(c, v) }) }),
  },
}));

afterEach(() => jest.restoreAllMocks());

it("her etiketin İngilizcesi var", () => {
  jest.spyOn(i18n, "getLocale").mockReturnValue("en");
  const missing = GENRE_SECTIONS.flatMap((s) => s.chips).filter((c) => genreLabel(c.label) === c.label);
  expect(missing.map((c) => c.label)).toEqual([]);
});

it("seçim → kayıt: dizideki birleşik tür bir kez yazılır; kayıt → seçim aynı etiketleri verir", () => {
  const sections = genreSections(new Set());
  const selected = new Set(["video:Bilim Kurgu", "video:Fantastik"]);
  const picks = picksOf(sections, selected);
  expect(picks).toEqual([
    { type: "movie", genre: "Bilim Kurgu" },
    { type: "tv", genre: "Bilim Kurgu & Fantastik" },
    { type: "movie", genre: "Fantastik" },
  ]);
  expect(selectedOf(sections, picks)).toEqual(selected);
});

it("kapatılan içerik türleri çıkar; boş kalan bölüm gösterilmez", () => {
  const sections = genreSections(new Set(["movie", "game"]));
  expect(sections.map((s) => s.key)).toEqual(["video", "anime", "book"]);
  const labels = sections[0].chips.map((c) => c.label);
  expect(labels).toContain("Komedi");
  // Korku yalnızca filmde var.
  expect(labels).not.toContain("Korku");
  expect(picksOf(sections, new Set(["video:Komedi"]))).toEqual([{ type: "tv", genre: "Komedi" }]);
});

it("yalnızca kendi türlerini okur, seçimi tek çağrıda kaydeder, hatayı fırlatır", async () => {
  await expect(getMyGenres("u1")).resolves.toEqual([{ type: "movie", genre: "Korku" }]);
  expect(mockEq).toHaveBeenCalledWith("user_id", "u1");
  await saveMyGenres([{ type: "game", genre: "Yarış" }]);
  expect(mockRpc).toHaveBeenCalledWith("set_my_genres", { p_genres: [{ type: "game", genre: "Yarış" }] });
  mockRpc.mockResolvedValueOnce({ error: new Error("x") });
  await expect(saveMyGenres([])).rejects.toThrow("x");
});
