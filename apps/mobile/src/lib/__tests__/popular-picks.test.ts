import { discover } from "@/lib/discover";
import { franchiseKey, getPopularPicks, onePerFranchise } from "@/lib/popular-picks";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
const mockHome = jest.fn((): Promise<unknown> => Promise.resolve({ data: { shelves: [] } }));
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return { from: (n: string) => mockDb.supabase.from(n), functions: { invoke: () => mockHome() } };
  },
}));
jest.mock("@/lib/discover", () => ({ discover: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
let mockLocale = "tr";
jest.mock("@/lib/i18n", () => ({ getLocale: () => mockLocale }));

const row = (id: string, title: string, type = "movie") => ({
  id,
  type,
  title,
  original_title: null,
  year: 2000,
  poster_url: "https://x/p.jpg",
  genres: null,
});
const ONLY_MOVIES = new Set(["tv", "game", "anime", "book", "manga", "novel", "music", "podcast"]);

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
  mockLocale = "tr";
  (discover as jest.Mock).mockResolvedValue({ results: [] });
});

it.each([
  ["Avengers: Endgame", "avengers"],
  ["The Avengers", "avengers"],
  ["Portal 2", "portal"],
  ["Grand Theft Auto V Legacy", "grand theft auto"],
  ["Attack on Titan Season 2", "attack on titan"],
  ["Harry Potter ve Sırlar Odası", "harry potter"],
  ["Harry Potter and the Deathly Hallows", "harry potter"],
  ["1984", "1984"],
])("%s aynı serinin ortak adına iner", (title, key) => expect(franchiseKey(title)).toBe(key));

it("seriden yalnızca en bilineni kalır, sıra korunur", () => {
  const list = [{ title: "The Avengers" }, { title: "Inception" }, { title: "Avengers: Endgame" }];
  expect(onePerFranchise(list).map((i) => i.title)).toEqual(["The Avengers", "Inception"]);
});

it("en çok oy alanlar gelir; kapatılan türler hiç sorulmaz", async () => {
  mockDb.respond("from:media_items", { data: [row("a", "Inception"), row("b", "Portal"), row("c", "Portal 2")] });
  const shelves = await getPopularPicks(ONLY_MOVIES);
  expect(shelves.map((s) => s.key)).toEqual(["movies"]);
  expect(shelves[0].items.map((i) => i.id)).toEqual(["a", "b"]);
  expect(mockDb.count("from:media_items")).toBe(1);
  expect(mockDb.call("from:media_items").args("order")).toEqual([
    ["metadata->vote_count", { ascending: false, nullsFirst: false }],
  ]);
  expect(mockHome).not.toHaveBeenCalled();
});

it("Türkçe kullanıcıda yerli yapımlar ikinci raf olur, İngilizcede sorulmaz", async () => {
  mockDb.respond("from:media_items", { data: [row("a", "Inception")] });
  (discover as jest.Mock).mockResolvedValue({
    results: [
      { id: "y", type: "movie", title: "Yerli", posterUrl: "p" },
      { id: "z", type: "movie", title: "Kapaksız", posterUrl: null },
    ],
  });
  const shelves = await getPopularPicks(ONLY_MOVIES);
  expect(shelves.map((s) => s.key)).toEqual(["movies", "local"]);
  expect(shelves[1].items.map((i) => i.id)).toEqual(["y"]);
  expect(discover).toHaveBeenCalledWith(expect.objectContaining({ type: "movie", country: "TR", sort: "rating" }));

  mockLocale = "en";
  (discover as jest.Mock).mockClear();
  mockDb.respond("from:media_items", { data: [row("a", "Inception")] });
  await getPopularPicks(ONLY_MOVIES);
  expect(discover).not.toHaveBeenCalled();
});

it("yerli yapımlar gecikirse liste onu beklemez", async () => {
  jest.useFakeTimers();
  mockDb.respond("from:media_items", { data: [row("a", "Inception")] });
  (discover as jest.Mock).mockReturnValue(new Promise(() => {}));
  const p = getPopularPicks(ONLY_MOVIES);
  await jest.advanceTimersByTimeAsync(2600);
  expect((await p).map((s) => s.key)).toEqual(["movies"]);
  jest.useRealTimers();
});

it("müzik ana sayfa rafından gelir; hiçbir şey alınamazsa hata", async () => {
  mockHome.mockResolvedValueOnce({
    data: {
      shelves: [
        { key: "movies", items: [{ id: "yeni", type: "movie", title: "Vizyonda" }] },
        { key: "music_am_v2", items: [{ id: "s", type: "music", title: "Şarkı" }] },
      ],
    },
  });
  const all = new Set(["movie", "tv", "game", "anime", "book", "manga", "novel", "podcast"]);
  expect(await getPopularPicks(all)).toEqual([{ key: "music", items: [{ id: "s", type: "music", title: "Şarkı" }] }]);

  mockDb.respond("from:media_items", { data: null, error: { message: "x" } });
  await expect(getPopularPicks(ONLY_MOVIES)).rejects.toThrow();
});
