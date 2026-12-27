import { clearLibraryCache, syncLibrary } from "@/lib/library-sync";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/calendar", () => ({ refreshCalendarFor: jest.fn() }));
let mockMode = "auto";
jest.mock("@/lib/title-mode", () => ({ getTitleMode: () => mockMode }));

const row = (id: string, day: number, p: Record<string, unknown> = {}) => ({
  media_id: id,
  status: "planned",
  rating: null,
  source: "manual",
  owned: false,
  updated_at: `2026-12-${day}T10:00:00+00:00`,
  progress_season: null,
  progress_episode: null,
  ...p,
  media_items: { id, type: "movie", title: `Ad ${id}`, original_title: null, year: 2020, poster_url: null, genres: [] },
});
const sync = (total: number, changed: string[] = [], now = "t1") =>
  mockDb.respond("rpc:library_sync", { data: { now, total, changed } });
const rows = (...r: ReturnType<typeof row>[]) => mockDb.respond("from:user_library", { data: r });
const ids = async () => (await syncLibrary("me")).map((i) => i.media.id);
const reads = () => mockDb.count("from:user_library");

beforeEach(async () => {
  mockDb.reset();
  clearLibraryCache();
  mockMode = "auto";
  sync(2);
  rows(row("b", 20), row("a", 10));
  expect(await ids()).toEqual(["b", "a"]);
  expect(reads()).toBe(1);
});

it("değişiklik yoksa yeniden okunmaz, aynı liste döner", async () => {
  const first = await (sync(2), syncLibrary("me"));
  sync(2);
  expect(await syncLibrary("me")).toBe(first);
  expect(reads()).toBe(1);
  expect(mockDb.call("rpc:library_sync", 1).first("rpc")).toEqual({ p_since: "t1" });
});

it("yalnızca değişen ve yeni eklenen okunur, sıra sunucudaki gibi", async () => {
  sync(3, ["a", "c"], "t2");
  rows(row("a", 25, { rating: 9 }), row("c", 22));
  const list = await syncLibrary("me");
  expect(list.map((i) => [i.media.id, i.rating])).toEqual([
    ["a", 9],
    ["c", null],
    ["b", null],
  ]);
  expect(mockDb.call("from:user_library", 1).args("in")).toEqual([["media_id", ["a", "c"]]]);
});

it("silinen olduysa ya da çok şey değiştiyse bütünü okunur", async () => {
  sync(1);
  rows(row("b", 20));
  expect(await ids()).toEqual(["b"]);
  expect(reads()).toBe(2);
  sync(
    300,
    Array.from({ length: 201 }, (_, i) => `x${i}`),
  );
  rows(row("b", 20));
  await ids();
  expect(reads()).toBe(3);
});

it("sunucu değişiklikleri söyleyemezse eskisi gibi bütünü okunur ve saklanmaz", async () => {
  for (const n of [2, 3]) {
    mockDb.respond("rpc:library_sync", { error: { message: "yok" } });
    rows(row("b", 20));
    expect(await ids()).toEqual(["b"]);
    expect(reads()).toBe(n);
  }
});

it("içerik adı tercihi ya da kullanıcı değişince eldeki kullanılmaz", async () => {
  mockMode = "local";
  sync(1);
  rows(row("a", 10));
  expect(await ids()).toEqual(["a"]);
  sync(1);
  rows(row("z", 10));
  expect((await syncLibrary("baskasi")).map((i) => i.media.id)).toEqual(["z"]);
  expect(mockDb.call("rpc:library_sync", 2).first("rpc")).toEqual({ p_since: null });
});

it("okuma hatası gizlenmez, sonraki deneme çalışır", async () => {
  sync(3, ["c"]);
  mockDb.respond("from:user_library", { error: { message: "ağ" } });
  await expect(syncLibrary("me")).rejects.toBeTruthy();
  sync(3, ["c"]);
  rows(row("c", 22));
  expect(await ids()).toEqual(["c", "b", "a"]);
});
