import {
  blockUser,
  canCommentOn,
  existingRecommendations,
  follow,
  getBlockedIds,
  getInbox,
  getMessages,
  getRelation,
  markThreadsRead,
  muteUser,
  report,
  searchUsers,
  sendMessage,
  sendRecommendations,
  unblockUser,
  unfollow,
  clearConversation,
  deleteMessage,
  getThreads,
  listFollowers,
  removeFollower,
} from "@/lib/social";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

beforeEach(() => mockDb.reset());

describe("searchUsers", () => {
  it("sunucuda arar; @ ve boşluk atılır, takip durumu gelir", async () => {
    mockDb.respond("rpc:search_people", {
      data: [
        {
          id: "u1",
          username: "irem",
          display_name: "İrem",
          avatar_url: null,
          is_private: true,
          follow_state: "requested",
        },
      ],
    });
    expect(await searchUsers("  @irem ")).toEqual([
      { id: "u1", username: "irem", displayName: "İrem", avatarUrl: null, isPrivate: true, followState: "requested" },
    ]);
    expect(mockDb.call("rpc:search_people").first("rpc")).toEqual({ p_query: "irem" });
  });

  it("2 harften kısa aramada istek atılmaz", async () => {
    expect(await searchUsers(" @a")).toEqual([]);
    expect(mockDb.calls).toHaveLength(0);
  });

  it("hata yutulmaz", async () => {
    mockDb.respond("rpc:search_people", { error: { message: "x" } });
    await expect(searchUsers("irem")).rejects.toBeTruthy();
  });
});

it("getRelation dört ilişkiyi de benim tarafımdan sorgular", async () => {
  mockDb.respond("from:follows", { data: { follower_id: "me" } });
  mockDb.respond("from:mutes", { data: { muter_id: "me" } });
  expect(await getRelation("me", "o")).toEqual({ following: true, blocked: false, muted: true, requested: false });
  expect(mockDb.call("from:blocks").args("eq")).toEqual([
    ["blocker_id", "me"],
    ["blocked_id", "o"],
  ]);
  expect(mockDb.call("from:follow_requests").args("eq")).toEqual([
    ["requester_id", "me"],
    ["target_id", "o"],
  ]);
});

describe("takip", () => {
  it("gizli hesaba istek gider", async () => {
    mockDb.respond("rpc:follow_user", { data: "requested" }, { data: "following" });
    expect(await follow("me", "o")).toBe("requested");
    expect(await follow("me", "o")).toBe("following");
    expect(mockDb.call("rpc:follow_user").first("rpc")).toEqual({ p_target: "o" });
  });

  it("takipten çıkınca bekleyen istek de geri çekilir; hata fırlatılır", async () => {
    await unfollow("me", "o");
    expect(mockDb.call("from:follows").args("eq")).toEqual([
      ["follower_id", "me"],
      ["following_id", "o"],
    ]);
    expect(mockDb.call("from:follow_requests").args("delete")).toHaveLength(1);
    mockDb.respond("from:follow_requests", { error: { message: "olmadı" } });
    await expect(unfollow("me", "o")).rejects.toEqual({ message: "olmadı" });
  });
});

describe("engelleme / sessize alma / şikâyet", () => {
  it("çift engelleme ve çift sessize alma sorun değil", async () => {
    mockDb.respond("from:blocks", { error: { message: "dup", code: "23505" } });
    mockDb.respond("from:mutes", { error: { message: "dup", code: "23505" } });
    await expect(blockUser("me", "o")).resolves.toBeUndefined();
    await expect(muteUser("me", "o")).resolves.toBeUndefined();
    expect(mockDb.call("from:blocks").first("insert")).toEqual({ blocker_id: "me", blocked_id: "o" });
  });

  it("engel kaldırma yalnızca benim engelimi siler; engellenenler kümesi", async () => {
    await unblockUser("me", "o");
    expect(mockDb.call("from:blocks").args("eq")).toEqual([
      ["blocker_id", "me"],
      ["blocked_id", "o"],
    ]);
    mockDb.respond("from:blocks", { data: [{ blocked_id: "x" }, { blocked_id: "y" }] });
    expect(await getBlockedIds("me")).toEqual(new Set(["x", "y"]));
  });

  it("şikâyet gerekçesi 500 karakterle sınırlanır", async () => {
    await report("me", "review", "r1", "x".repeat(800));
    const body = mockDb.call("from:reports").first("insert") as { reason: string; reporter_id: string };
    expect(body.reason).toHaveLength(500);
    expect(body.reporter_id).toBe("me");
  });
});

describe("öneriler", () => {
  it("boş alıcı listesinde istek yok; içerik ya da liste hedefi doğru sütuna yazılır", async () => {
    await sendRecommendations("me", { mediaId: "m1" }, [], "x");
    expect(mockDb.calls).toHaveLength(0);
    await sendRecommendations("me", { listId: "l1" }, ["a", "b"], "  ");
    expect(mockDb.call("from:recommendations").first("insert")).toEqual([
      { from_user: "me", to_user: "a", media_id: null, list_id: "l1", note: null },
      { from_user: "me", to_user: "b", media_id: null, list_id: "l1", note: null },
    ]);
  });

  it("existingRecommendations kişi başına en yeni sohbeti iki yönde de bulur", async () => {
    mockDb.respond("from:recommendations", {
      data: [
        { id: "r3", from_user: "a", to_user: "me" },
        { id: "r2", from_user: "me", to_user: "b" },
        { id: "r1", from_user: "me", to_user: "a" },
      ],
    });
    const m = await existingRecommendations("me", { mediaId: "m1" });
    expect(m).toEqual(
      new Map([
        ["a", { id: "r3", byMe: false }],
        ["b", { id: "r2", byMe: true }],
      ]),
    );
    expect(mockDb.call("from:recommendations").args("eq")).toEqual([["media_id", "m1"]]);
  });

  it("gelen kutusunda engellediklerimin önerileri ve silinmiş içerikler görünmez", async () => {
    const from = (id: string) => ({ id, username: id, display_name: null, avatar_url: null });
    const media = { id: "m1", type: "movie", title: "Film", poster_url: null, year: 2020 };
    mockDb.respond("from:recommendations", {
      data: [
        { id: "r1", note: null, created_at: "t", read_at: null, from: from("a"), media },
        { id: "r2", note: null, created_at: "t", read_at: null, from: from("blocked"), media },
        { id: "r3", note: null, created_at: "t", read_at: null, from: from("a"), media: null },
      ],
    });
    mockDb.respond("from:blocks", { data: [{ blocked_id: "blocked" }] });
    expect((await getInbox("me")).map((r) => r.id)).toEqual(["r1"]);
    expect(mockDb.call("from:recommendations").args("eq")).toEqual([["to_user", "me"]]);
  });
});

describe("mesajlar", () => {
  it("sendMessage gönderen olarak beni yazar, metni kırpar", async () => {
    mockDb.respond("from:recommendation_messages", {
      data: { id: "x", sender_id: "me", body: "selam", created_at: "t", read_at: null },
    });
    await sendMessage("me", "r1", "  selam ");
    expect(mockDb.call("from:recommendation_messages").first("insert")).toEqual({
      recommendation_id: "r1",
      sender_id: "me",
      body: "selam",
      meme_id: null,
    });
  });

  it("sendMessage yanıtlanan mesajı ya da öneriyi yazar", async () => {
    const row = { data: { id: "x", sender_id: "me", body: "s", created_at: "t", read_at: null, reply_to: "m1" } };
    mockDb.respond("from:recommendation_messages", row);
    expect((await sendMessage("me", "r1", "s", undefined, { kind: "message", id: "m1" })).replyTo).toBe("m1");
    expect(mockDb.call("from:recommendation_messages").first("insert")).toMatchObject({ reply_to: "m1" });
    mockDb.reset();
    mockDb.respond("from:recommendation_messages", { data: { ...row.data, reply_to: null, replies_rec: true } });
    expect((await sendMessage("me", "r1", "s", undefined, { kind: "rec", id: "r1" })).repliesRec).toBe(true);
    expect(mockDb.call("from:recommendation_messages").first("insert")).toMatchObject({ replies_rec: true });
  });

  it("markThreadsRead yalnızca karşı tarafın mesajlarını ve bana gelen önerileri okundu yapar", async () => {
    await markThreadsRead("me", ["r1", "r2"]);
    const msgs = mockDb.call("from:recommendation_messages");
    expect(msgs.args("neq")).toEqual([["sender_id", "me"]]);
    expect(msgs.args("in")).toEqual([["recommendation_id", ["r1", "r2"]]]);
    const recs = mockDb.call("from:recommendations");
    expect(recs.args("in")).toEqual([["id", ["r1", "r2"]]]);
    expect(recs.args("eq")).toEqual([["to_user", "me"]]);
    const notes = mockDb.call("from:notifications");
    expect(notes.args("eq")).toEqual([["user_id", "me"]]);
    expect(notes.args("in")).toEqual([["url", ["/recommendation/r1", "/recommendation/r2"]]]);
  });

  it("markThreadsRead boş listede istek atmaz", async () => {
    await markThreadsRead("me", []);
    expect(mockDb.calls).toHaveLength(0);
  });

  it("getMessages çok öneride istekleri böler, mesajları eskiden yeniye birleştirir", async () => {
    const row = (id: string, at: string) => ({ id, recommendation_id: "r", sender_id: "o", body: id, created_at: at });
    mockDb.respond(
      "from:recommendation_messages",
      { data: [row("c", "2026-12-03"), row("a", "2026-12-01")] },
      { data: [row("b", "2026-12-02")] },
    );
    const got = await getMessages(Array.from({ length: 61 }, (_, i) => `r${i}`));
    expect(got.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(mockDb.calls.filter((c) => c.target === "from:recommendation_messages")).toHaveLength(2);
  });

  it("şikâyet ettiğim mesajın içeriği gelmez, diğerleri gelir", async () => {
    const row = (id: string) => ({ id, recommendation_id: "r", sender_id: "o", body: id, created_at: id });
    mockDb.respond("from:recommendation_messages", { data: [row("b"), row("a")] });
    mockDb.respond("rpc:my_reported_messages", { data: ["b"] });
    const got = await getMessages(["r"]);
    expect(got.map((m) => [m.body, !!m.reported])).toEqual([
      ["a", false],
      ["", true],
    ]);
  });
});

it("mesaj şikâyeti doğrudan tabloya değil fonksiyona gider", async () => {
  await report("me", "message", "m1", "Spam");
  await report("me", "group_message", "m2", "Spam");
  expect(mockDb.calls.map((c) => c.target)).toEqual(["rpc:report_message", "rpc:report_message"]);
  expect(mockDb.call("rpc:report_message").first("rpc")).toEqual({ p_id: "m1", p_group: false, p_reason: "Spam" });
});

it("deleteMessage ve clearConversation RPC argümanları; hata yukarı çıkar", async () => {
  mockDb.respond("rpc:delete_message", { data: null }, { error: { message: "message_not_found" } });
  await deleteMessage("m1", true);
  expect(mockDb.call("rpc:delete_message").first("rpc")).toEqual({ p_id: "m1", p_group: true });
  await expect(deleteMessage("m1")).rejects.toMatchObject({ message: "message_not_found" });
  await clearConversation("o");
  expect(mockDb.call("rpc:clear_conversation").first("rpc")).toEqual({ p_other: "o" });
});

it("getThreads sildiğim sohbetleri vermez, istenirse verir", async () => {
  const row = (id: string, cleared_at: string | null) => ({
    id,
    created_at: "2026-12-01",
    unread: 0,
    cleared_at,
    media_id: "m",
    media_type: "movie",
  });
  const data = [row("r1", null), row("r2", "2026-12-05")];
  mockDb.respond("rpc:my_recommendation_threads", { data }, { data });
  expect((await getThreads("me")).map((x) => x.id)).toEqual(["r1"]);
  expect((await getThreads("me", { cleared: true })).map((x) => x.id)).toEqual(["r1", "r2"]);
});

it("canCommentOn sunucu hata verirse izin verir (sunucu yine denetler)", async () => {
  mockDb.respond("rpc:can_comment_on", { data: false }, { error: { message: "ağ" } });
  expect(await canCommentOn("o")).toBe(false);
  expect(await canCommentOn("o")).toBe(true);
});

it("takipçiler: benim takip edildiğim satırlardan, en yeni önce; 1000'den fazlası da gelir", async () => {
  const row = (id: string) => ({ profiles: { id, username: id, display_name: null, avatar_url: null } });
  mockDb.respond(
    "from:follows",
    { data: Array.from({ length: 1000 }, (_, i) => row(`u${i}`)) },
    { data: [row("son"), { profiles: null }] },
  );
  const list = await listFollowers("me");
  expect(list).toHaveLength(1001);
  expect(list[1000].id).toBe("son");
  expect(mockDb.calls[0].args("eq")).toEqual([["following_id", "me"]]);
});

it("takipçi çıkarma sunucu hata verirse sessiz kalmaz", async () => {
  mockDb.respond("rpc:remove_follower", { error: { message: "yok" } });
  await expect(removeFollower("o")).rejects.toEqual({ message: "yok" });
});
