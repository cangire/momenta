import { getTypeCovers, type LibraryStatRow } from "@/lib/profile";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

beforeEach(() => mockDb.reset());

const stat = (p: Partial<LibraryStatRow>): LibraryStatRow => ({
  type: "movie",
  status: "completed",
  owned: false,
  items: 1,
  playtime_minutes: 0,
  ...p,
});
const item = (id: string, title = id) => ({ media_items: { id, title, poster_url: null } });

it("kaydı olan türler sorulur; bitirilen yoksa sürenler, yalnızca istek listesindekiler sorulmaz", async () => {
  mockDb.respond("from:user_library", { data: [item("a")] }, { data: [item("b")] });
  const covers = await getTypeCovers("me", [
    stat({}),
    stat({ status: "in_progress" }),
    stat({ type: "tv", status: "in_progress" }),
    stat({ type: "game", status: "planned" }),
  ]);
  expect(Object.keys(covers)).toEqual(["movie", "tv"]);
  expect(mockDb.calls.map((c) => c.args("eq"))).toEqual([
    [
      ["user_id", "me"],
      ["status", "completed"],
      ["media_items.type", "movie"],
    ],
    [
      ["user_id", "me"],
      ["status", "in_progress"],
      ["media_items.type", "tv"],
    ],
  ]);
});

it("iki platformdaki aynı oyun bir kez, en çok üç kapak", async () => {
  mockDb.respond("from:user_library", {
    data: [item("1", "Hades"), item("2", "Hades"), item("3", "Celeste"), item("4", "Portal"), item("5", "Braid")],
  });
  const covers = await getTypeCovers("me", [stat({ type: "game" })]);
  expect(covers.game?.map((c) => c.id)).toEqual(["1", "3", "4"]);
});
