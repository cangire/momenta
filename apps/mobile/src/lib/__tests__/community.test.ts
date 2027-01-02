import {
  createPost,
  getComments,
  getCreationExtras,
  getLibraryCommentCounts,
  isoToTr,
  libraryCommentCount,
  linkLabel,
  parseTrDate,
  postComment,
  setCreationLike,
  setPinnedCreation,
} from "@/lib/community";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

beforeEach(() => mockDb.reset());

describe("tarih yardımcıları", () => {
  it("parseTrDate: geçerli tarih ISO'ya, boş '', geçersiz null", () => {
    expect(parseTrDate("12.03.2027")).toBe("2027-03-12");
    expect(parseTrDate("1/2/2027")).toBe("2027-02-01");
    expect(parseTrDate("  ")).toBe("");
    expect(parseTrDate("31.02.2027")).toBeNull();
    expect(parseTrDate("2027-03-12")).toBeNull();
  });
  it("isoToTr parseTrDate'in tersi", () => {
    expect(isoToTr("2027-03-12")).toBe("12.03.2027");
    expect(parseTrDate(isoToTr("2027-03-12"))).toBe("2027-03-12");
    expect(isoToTr(null)).toBe("");
  });
});

it("linkLabel bilinen siteleri adıyla, diğerlerini alan adıyla gösterir", () => {
  expect(linkLabel("https://www.youtube.com/watch?v=x")).toBe("YouTube");
  expect(linkLabel("https://m.youtube.com/x")).toBe("YouTube");
  expect(linkLabel("https://store.steampowered.com/app/1")).toBe("Steam");
  expect(linkLabel("https://ornek.com.tr/a")).toBe("ornek.com.tr");
  // Benzer ama farklı alan adı bilinen siteymiş gibi görünmemeli.
  expect(linkLabel("https://notyoutube.com/x")).toBe("notyoutube.com");
  expect(linkLabel("bağlantı değil")).toBe("Bağlantı");
});

describe("yorumlar", () => {
  it("getComments alanları eşler, eksik sayaçları sıfırlar", async () => {
    mockDb.respond("rpc:comment_list", {
      data: [
        {
          id: "c1",
          created_at: "t",
          body: "güzel",
          is_critique: true,
          user_id: "u1",
          username: "ali",
          display_name: null,
          avatar_url: null,
          like_count: "2",
        },
      ],
    });
    const [c] = await getComments("creation", "x1");
    expect(mockDb.call("rpc:comment_list").first("rpc")).toEqual({ p_type: "creation", p_target: "x1" });
    expect(c).toMatchObject({ id: "c1", isCritique: true, parentId: null, likeCount: 2, likedByMe: false });
  });

  it("yorum dil denetimi için sunucudan geçer; engellenirse sunucunun mesajı gösterilir", async () => {
    await postComment("post", "p1", "selam", false);
    expect(mockDb.call("fn:community").first("invoke")).toEqual({
      body: { action: "comment", targetType: "post", targetId: "p1", body: "selam", isCritique: false, parentId: null },
    });
    mockDb.respond("fn:community", {
      error: { message: "x", context: new Response(JSON.stringify({ error: "Hakaret içeriyor." })) } as never,
    });
    await expect(createPost({ body: "…", mediaId: null, hasSpoiler: false })).rejects.toThrow("Hakaret içeriyor.");
  });

  it("ekli yorum: GIF ya da anlık bağı gönderilir; gelen ek eşlenir, göremediğin anlık işaretlenir", async () => {
    const gif = { kind: "gif" as const, slug: "s", url: "https://static.klipy.com/a.webp", width: 2, height: 1 };
    await postComment("post", "p1", "", false, null, { gif });
    await postComment("post", "p1", "", false, null, { memeId: "m1" });
    const bodies = mockDb.calls.map((c) => (c.first("invoke") as { body: object }).body);
    expect(bodies[0]).toMatchObject({ body: "", gif });
    expect(bodies[1]).toMatchObject({ body: "", memeId: "m1" });

    const row = { created_at: "t", body: "", is_critique: false, user_id: "u", username: "a", display_name: null };
    const meme = { id: "m1", imageUrl: "u", aspect: 1, topText: null, bottomText: null, hasSpoiler: true };
    mockDb.respond("rpc:comment_list", {
      data: [
        { ...row, id: "1", gif },
        { ...row, id: "2", meme_id: "m1", meme },
        { ...row, id: "3", meme_id: "m2", meme: null },
      ],
    });
    const list = await getComments("post", "p1");
    expect(list[0]).toMatchObject({ gif, meme: null, memeGone: false });
    expect(list[1]).toMatchObject({ gif: null, meme, memeGone: false });
    expect(list[2]).toMatchObject({ meme: null, memeGone: true });
  });

  it("sunucu mesajı okunamazsa genel hata", async () => {
    mockDb.respond("fn:community", { error: { message: "ağ" } });
    await expect(postComment("post", "p1", "x", false)).rejects.toThrow("Gönderilemedi");
  });
});

it("beğeni: çift beğeni sorun değil; sabitleme yalnızca kendi profilime", async () => {
  mockDb.respond("from:creation_likes", { error: { message: "dup", code: "23505" } });
  await expect(setCreationLike("c1", true)).resolves.toBeUndefined();
  await setPinnedCreation("me", "c1");
  const p = mockDb.call("from:profiles");
  expect(p.first("update")).toEqual({ pinned_creation_id: "c1" });
  expect(p.args("eq")).toEqual([["id", "me"]]);
});

it("getCreationExtras eksik alanları boş verir", async () => {
  mockDb.respond("from:creations", {
    data: { gallery_urls: ["a"], video_url: null, credits: null, extra_links: null },
  });
  expect(await getCreationExtras("c1")).toEqual({ gallery: ["a"], videoUrl: null, credits: [], links: [] });
});

describe("kütüphane yorum sayıları", () => {
  it("boş listede istek yok", async () => {
    expect(await getLibraryCommentCounts([])).toEqual(new Map());
    expect(mockDb.calls).toHaveLength(0);
  });

  it("aynı anda gelen istekler tek RPC'de toplanır", async () => {
    mockDb.respond("rpc:library_comment_counts", {
      data: [{ user_id: "a", media_id: "m1", n: "3" }],
    });
    const [x, y] = await Promise.all([libraryCommentCount("a", "m1"), libraryCommentCount("b", "m2")]);
    expect([x, y]).toEqual([3, 0]);
    expect(mockDb.count("rpc:library_comment_counts")).toBe(1);
    expect(mockDb.call("rpc:library_comment_counts").first("rpc")).toEqual({
      p_users: ["a", "b"],
      p_media: ["m1", "m2"],
    });
  });
});
