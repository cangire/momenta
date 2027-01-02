import {
  addManyToList,
  addToList,
  copyList,
  createList,
  getLikedLists,
  getList,
  getListExtras,
  getListSharedWith,
  getUserLists,
  myListsWith,
  rateList,
  removeFromList,
  saveOrder,
  setItemNote,
  setLiked,
  shareList,
  unshareList,
} from "@/lib/lists";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

beforeEach(() => mockDb.reset());

const summaryRow = {
  id: "l1",
  user_id: "u1",
  username: "can",
  display_name: null,
  avatar_url: null,
  title: "Favoriler",
  description: null,
  is_public: true,
  updated_at: "2026-12-01",
  item_count: 2,
  like_count: 1,
  liked_by_me: false,
  covers: null,
  types: null,
};

it("getUserLists kullanıcının listelerini RPC ile alır ve boş dizileri doldurur", async () => {
  mockDb.respond("rpc:list_summaries", { data: [summaryRow] });
  const [l] = await getUserLists("u1");
  expect(mockDb.call("rpc:list_summaries").first("rpc")).toEqual({ p_user: "u1", p_list: null });
  expect(l).toMatchObject({ id: "l1", owner: { id: "u1", username: "can" }, covers: [], types: [], isPublic: true });
});

describe("getList", () => {
  it("görülemeyen liste null", async () => {
    mockDb.respond("rpc:list_summaries", { data: [] });
    expect(await getList("l1")).toBeNull();
  });

  it("silinmiş içerikleri atar, puanı metadata'dan okur", async () => {
    mockDb.respond("rpc:list_summaries", { data: [summaryRow] });
    mockDb.respond("from:list_items", {
      data: [
        {
          position: 0,
          note: "mutlaka",
          media: {
            id: "m1",
            type: "movie",
            title: "Film",
            original_title: null,
            year: 2020,
            poster_url: null,
            genres: null,
            metadata: { vote_average: 8.1, vote_count: 900 },
          },
        },
        { position: 1, note: null, media: null },
      ],
    });
    const res = await getList("l1");
    expect(res?.entries).toEqual([
      {
        position: 0,
        note: "mutlaka",
        media: {
          id: "m1",
          type: "movie",
          title: "Film",
          originalTitle: null,
          year: 2020,
          posterUrl: null,
          genres: [],
          voteAverage: 8.1,
          voteCount: 900,
        },
      },
    ]);
    expect(mockDb.call("from:list_items").args("eq")).toEqual([["list_id", "l1"]]);
  });

  it("öğe sorgusu hata verirse fırlatır", async () => {
    mockDb.respond("rpc:list_summaries", { data: [summaryRow] });
    mockDb.respond("from:list_items", { error: { message: "yetki" } });
    await expect(getList("l1")).rejects.toEqual({ message: "yetki" });
  });
});

it("createList başlığı kırpar, boş açıklamayı null yazar", async () => {
  mockDb.respond("from:lists", { data: { id: "yeni" } });
  expect(await createList({ title: "  Yaz  ", description: "   ", isPublic: false })).toBe("yeni");
  expect(mockDb.call("from:lists").first("insert")).toEqual({ title: "Yaz", description: null, is_public: false });
});

describe("addToList", () => {
  it("listenin sonuna ekler", async () => {
    mockDb.respond("from:list_items", { data: [{ position: 4 }] });
    await addToList("l1", "m1");
    expect(mockDb.call("from:list_items", 1).first("insert")).toEqual({ list_id: "l1", media_id: "m1", position: 5 });
  });

  it("boş listede 0'dan başlar; zaten listedeyse hata vermez", async () => {
    mockDb.respond("from:list_items", { data: [] }, { error: { message: "dup", code: "23505" } });
    await expect(addToList("l1", "m1")).resolves.toBeUndefined();
    expect(mockDb.call("from:list_items", 1).first("insert")).toMatchObject({ position: 0 });
  });

  it("başka hatalar fırlatılır", async () => {
    mockDb.respond("from:list_items", { data: [] }, { error: { message: "yetki", code: "42501" } });
    await expect(addToList("l1", "m1")).rejects.toMatchObject({ code: "42501" });
  });
});

it("removeFromList ve setItemNote doğru satırı hedefler; boş not null", async () => {
  await removeFromList("l1", "m1");
  await setItemNote("l1", "m2", "  ");
  expect(mockDb.call("from:list_items", 0).args("eq")).toEqual([
    ["list_id", "l1"],
    ["media_id", "m1"],
  ]);
  expect(mockDb.call("from:list_items", 1).first("update")).toEqual({ note: null });
});

describe("saveOrder", () => {
  it("her öğeye sırasını yazar", async () => {
    await saveOrder("l1", ["b", "a"]);
    expect(mockDb.call("from:list_items", 0).first("update")).toEqual({ position: 0 });
    expect(mockDb.call("from:list_items", 1).args("eq")).toEqual([
      ["list_id", "l1"],
      ["media_id", "a"],
    ]);
  });

  it("biri başarısızsa fırlatır", async () => {
    mockDb.respond("from:list_items", {}, { error: { message: "olmadı" } });
    await expect(saveOrder("l1", ["a", "b"])).rejects.toEqual({ message: "olmadı" });
  });
});

it("myListsWith yalnızca kendi listelerimi sorar", async () => {
  mockDb.respond("from:list_items", { data: [{ list_id: "l1" }, { list_id: "l2" }] });
  expect(await myListsWith("m1", "me")).toEqual(new Set(["l1", "l2"]));
  expect(mockDb.call("from:list_items").args("eq")).toEqual([
    ["media_id", "m1"],
    ["lists.user_id", "me"],
  ]);
});

it("setLiked: çift beğeni sorun değil, beğeni geri alma kendi satırını siler", async () => {
  mockDb.respond("from:list_likes", { error: { message: "dup", code: "23505" } });
  await expect(setLiked("l1", "me", true)).resolves.toBeUndefined();
  await setLiked("l1", "me", false);
  expect(mockDb.call("from:list_likes", 1).args("eq")).toEqual([
    ["list_id", "l1"],
    ["user_id", "me"],
  ]);
});

describe("paylaşım", () => {
  it("shareList boş mesajı null gönderir, sayıyı döner", async () => {
    mockDb.respond("rpc:share_list", { data: 2 });
    expect(await shareList("l1", ["a", "b"], "  ")).toBe(2);
    expect(mockDb.call("rpc:share_list").first("rpc")).toEqual({ p_list: "l1", p_users: ["a", "b"], p_message: null });
  });

  it("shareList hatası mesajıyla fırlatılır", async () => {
    mockDb.respond("rpc:share_list", { error: { message: "en fazla 20 kişi" } });
    await expect(shareList("l1", ["a"], "")).rejects.toThrow("en fazla 20 kişi");
  });

  it("getListSharedWith ve unshareList", async () => {
    mockDb.respond("rpc:list_shared_with", {
      data: [{ user_id: "a", username: "ali", display_name: null, avatar_url: null }],
    });
    expect(await getListSharedWith("l1")).toEqual([{ id: "a", username: "ali", displayName: null, avatarUrl: null }]);
    await unshareList("l1", "a");
    expect(mockDb.call("from:list_shares").args("eq")).toEqual([
      ["list_id", "l1"],
      ["user_id", "a"],
    ]);
  });
});

it("addManyToList sona sırayla ekler, listede olanı atlar", async () => {
  mockDb.respond("from:list_items", { data: [{ position: 4 }] });
  await addManyToList("l1", ["a", "b"]);
  const upsert = mockDb.calls.find((c) => c.first("upsert"));
  expect(upsert?.first("upsert")).toEqual([
    { list_id: "l1", media_id: "a", position: 5 },
    { list_id: "l1", media_id: "b", position: 6 },
  ]);
});

it("liste ekleri: ortalama sayıya çevrilir, kaynağı görülmüyorsa boş", async () => {
  const row = { my_rating: 8, avg_rating: "7.3", rating_count: 3, my_copy: "c1", source_id: null, source_title: null };
  mockDb.respond("rpc:list_extras", { data: [row] });
  expect(await getListExtras("l1")).toEqual({ myRating: 8, average: 7.3, ratingCount: 3, myCopy: "c1", source: null });
});

it("puan, kopya ve yılın listeleri sunucu fonksiyonlarından", async () => {
  await rateList("l1", null);
  expect(mockDb.call("rpc:rate_list").first("rpc")).toEqual({ p_list: "l1", p_rating: null });
  mockDb.respond("rpc:copy_list", { data: "c1" });
  expect(await copyList("l1")).toBe("c1");
  mockDb.respond("rpc:my_liked_lists", {
    data: [{ id: "l1", title: "Yaz", owner: "Ayşe", rating: 9, item_count: 12, covers: [] }],
  });
  expect(await getLikedLists(2026)).toEqual([
    { id: "l1", title: "Yaz", owner: "Ayşe", rating: 9, itemCount: 12, covers: [] },
  ]);
  expect(mockDb.call("rpc:my_liked_lists").first("rpc")).toEqual({ p_year: 2026 });
});
