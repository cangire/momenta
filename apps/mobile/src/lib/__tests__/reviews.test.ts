import {
  addReply,
  deleteReply,
  deleteReview,
  listReplies,
  listReviews,
  saveReview,
  setReviewLike,
} from "@/lib/reviews";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

beforeEach(() => mockDb.reset());

const profile = { username: "ali", display_name: "Ali", avatar_url: null };
const review = (id: string, user_id: string, p: Record<string, unknown> = {}) => ({
  id,
  body: "güzel",
  has_spoiler: false,
  created_at: "2026-12-01",
  updated_at: null,
  user_id,
  profiles: profile,
  ...p,
});

describe("listReviews", () => {
  it("sessize alınanların ve silinmiş hesapların yorumları atılır; sayaçlar ve yazar puanı eklenir", async () => {
    mockDb.respond("from:reviews", {
      data: [review("r1", "a"), review("r2", "muted"), review("r3", "gone", { profiles: null })],
    });
    mockDb.respond("from:mutes", { data: [{ muted_id: "muted" }] });
    mockDb.respond("rpc:review_stats", { data: [{ review_id: "r1", likes: "3", replies: 1, liked_by_me: true }] });
    mockDb.respond("from:user_library", { data: [{ user_id: "a", status: "completed", rating: 9 }] });

    const res = await listReviews("m1");
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      id: "r1",
      author: { id: "a", username: "ali" },
      authorRating: 9,
      authorStatus: "completed",
      likes: 3,
      replies: 1,
      likedByMe: true,
    });
    // Yazar puanları yalnızca bu içerik ve listelenen yazarlar için.
    const lib = mockDb.call("from:user_library");
    expect(lib.args("eq")).toEqual([["media_id", "m1"]]);
    expect(lib.args("in")).toEqual([["user_id", ["a"]]]);
  });

  it("yorum yoksa kütüphane sorgusu atılmaz", async () => {
    mockDb.respond("from:reviews", { data: [] });
    expect(await listReviews("m1")).toEqual([]);
    expect(mockDb.count("from:user_library")).toBe(0);
  });

  it("hata fırlatılır", async () => {
    mockDb.respond("from:reviews", { error: { message: "db" } });
    await expect(listReviews("m1")).rejects.toEqual({ message: "db" });
  });
});

describe("saveReview / deleteReview", () => {
  it("yeni yorum eklenir, var olan yalnızca sahibince güncellenir", async () => {
    await saveReview("u1", "m1", { body: "  harika  ", hasSpoiler: true });
    expect(mockDb.call("from:reviews", 0).first("insert")).toEqual({
      user_id: "u1",
      media_id: "m1",
      body: "harika",
      has_spoiler: true,
    });
    await saveReview("u1", "m1", { body: "düzenlendi", hasSpoiler: false }, "r1");
    const upd = mockDb.call("from:reviews", 1);
    expect(upd.first("update")).toMatchObject({ body: "düzenlendi", has_spoiler: false });
    expect(upd.args("eq")).toEqual([
      ["id", "r1"],
      ["user_id", "u1"],
    ]);
  });

  it("silme yalnızca kendi yorumunu hedefler", async () => {
    await deleteReview("u1", "r1");
    expect(mockDb.call("from:reviews").args("eq")).toEqual([
      ["id", "r1"],
      ["user_id", "u1"],
    ]);
  });
});

it("setReviewLike çift beğeniyi yutar, diğer hataları fırlatır", async () => {
  mockDb.respond("from:review_likes", { error: { message: "dup", code: "23505" } });
  await expect(setReviewLike("u1", "r1", true)).resolves.toBeUndefined();
  mockDb.respond("from:review_likes", { error: { message: "yetki", code: "42501" } });
  await expect(setReviewLike("u1", "r1", false)).rejects.toMatchObject({ code: "42501" });
});

describe("cevaplar", () => {
  it("listReplies silinmiş hesapları atar", async () => {
    mockDb.respond("from:review_replies", {
      data: [review("c1", "a"), review("c2", "gone", { profiles: null })],
    });
    const res = await listReplies("r1");
    expect(res.map((r) => r.id)).toEqual(["c1"]);
    expect(mockDb.call("from:review_replies").args("eq")).toEqual([["review_id", "r1"]]);
  });

  it("addReply metni kırpar, deleteReply kendi cevabını hedefler", async () => {
    await addReply("u1", "r1", "  katılıyorum ", false);
    expect(mockDb.call("from:review_replies", 0).first("insert")).toEqual({
      review_id: "r1",
      user_id: "u1",
      body: "katılıyorum",
      has_spoiler: false,
    });
    await deleteReply("u1", "c1");
    expect(mockDb.call("from:review_replies", 1).args("eq")).toEqual([
      ["id", "c1"],
      ["user_id", "u1"],
    ]);
  });
});
