import {
  addMembers,
  canModerate,
  createGroup,
  disbandGroup,
  getGroupMessages,
  getGroupSeen,
  getMembers,
  getMyGroups,
  markGroupRead,
  removeGroupMessage,
  removeMember,
  renameGroup,
  sendGroupMessage,
  setGroupAdmin,
} from "@/lib/groups";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

beforeEach(() => mockDb.reset());

it("getMyGroups: içerik / liste bağı ve son mesaj eşlenir, okunmamış sayıya çevrilir", async () => {
  mockDb.respond("rpc:my_groups", {
    data: [
      {
        id: "g1",
        name: "Film",
        role: "owner",
        media_id: "m1",
        media_type: "movie",
        media_title: null,
        poster_url: null,
        list_id: null,
        list_title: null,
        member_count: 3,
        member_avatars: null,
        last_message: "selam",
        last_message_at: "2026-12-01",
        last_sender: null,
        last_spoiler: null,
        unread: "4",
        updated_at: "2026-12-01",
      },
    ],
  });
  const [g] = await getMyGroups();
  expect(g).toMatchObject({
    media: { id: "m1", type: "movie", title: "" },
    list: null,
    memberAvatars: [],
    lastMessage: { body: "selam", sender: "", spoiler: false },
    unread: 4,
  });
});

it("getMyGroups: yazısız son mesaj da son mesaj sayılır", async () => {
  mockDb.respond("rpc:my_groups", {
    data: [{ id: "g1", name: "Film", unread: 0, last_message: "", last_message_at: "2026-12-01", last_sender: "Elif" }],
  });
  expect((await getMyGroups())[0].lastMessage).toMatchObject({ body: "", sender: "Elif" });
});

it("createGroup ve addMembers RPC argümanları", async () => {
  mockDb.respond("rpc:create_chat_group", { data: "g1" });
  mockDb.respond("rpc:add_group_members", { data: 2 });
  expect(await createGroup({ name: "Kitap", memberIds: ["a"] })).toBe("g1");
  expect(mockDb.call("rpc:create_chat_group").first("rpc")).toEqual({
    p_name: "Kitap",
    p_media: null,
    p_list: null,
    p_members: ["a"],
  });
  expect(await addMembers("g1", ["b", "c"])).toBe(2);
  expect(mockDb.call("rpc:add_group_members").first("rpc")).toEqual({ p_group: "g1", p_users: ["b", "c"] });
});

it("createGroup hatası fırlatılır", async () => {
  mockDb.respond("rpc:create_chat_group", { error: { message: "en fazla 50 üye" } });
  await expect(createGroup({ name: "x", memberIds: [] })).rejects.toEqual({ message: "en fazla 50 üye" });
});

it("getMembers silinmiş profilleri atar", async () => {
  mockDb.respond("from:chat_group_members", {
    data: [
      { role: "owner", profile: { id: "a", username: "ali", display_name: null, avatar_url: null } },
      { role: "member", profile: null },
    ],
  });
  expect(await getMembers("g1")).toEqual([
    { id: "a", username: "ali", displayName: null, avatarUrl: null, role: "owner" },
  ]);
});

it("removeMember ve renameGroup doğru satırı hedefler", async () => {
  await removeMember("g1", "b");
  await renameGroup("g1", "  Yeni ad ");
  expect(mockDb.call("from:chat_group_members").args("eq")).toEqual([
    ["group_id", "g1"],
    ["user_id", "b"],
  ]);
  expect(mockDb.call("from:chat_groups").first("update")).toMatchObject({ name: "Yeni ad" });
});

describe("mesajlar", () => {
  const row = (id: string) => ({ id, sender_id: "a", body: id, has_spoiler: false, created_at: id });

  it("en yeni 300 mesajı alıp eskiden yeniye çevirir", async () => {
    mockDb.respond("from:chat_group_messages", { data: [row("3"), row("2"), row("1")] });
    const msgs = await getGroupMessages("g1");
    expect(msgs.map((m) => m.id)).toEqual(["1", "2", "3"]);
    expect(msgs[0]).toEqual({
      id: "1",
      senderId: "a",
      body: "1",
      hasSpoiler: false,
      createdAt: "1",
      meme: null,
      gif: null,
      media: null,
      post: null,
      replyTo: null,
      removedByAdmin: false,
      deleted: false,
    });
    expect(mockDb.call("from:chat_group_messages").args("limit")).toEqual([[300]]);
  });

  it("sunucuda gif sütunu yoksa onsuz yeniden sorar", async () => {
    mockDb.respond(
      "from:chat_group_messages",
      { error: { message: "column chat_group_messages.gif does not exist" } },
      { data: [row("1")] },
    );
    expect((await getGroupMessages("g1")).map((m) => m.id)).toEqual(["1"]);
    expect(mockDb.call("from:chat_group_messages", 1).first("select")).not.toContain("gif");
  });

  it("sunucuda paylaşım sütunları yoksa onlarsız yeniden sorar; varsa bağ eşlenir", async () => {
    mockDb.respond("from:chat_group_messages", {
      data: [{ ...row("1"), body: "", post_type: "review", post_id: "r1" }],
    });
    expect((await getGroupMessages("g1"))[0].post).toEqual({ type: "review", id: "r1" });
    mockDb.reset();
    mockDb.respond(
      "from:chat_group_messages",
      { error: { message: "column chat_group_messages.post_type does not exist" } },
      { data: [row("1")] },
    );
    expect((await getGroupMessages("g1")).map((m) => m.id)).toEqual(["1"]);
    expect(mockDb.call("from:chat_group_messages", 1).first("select")).not.toContain("post_type");
  });

  it("sendGroupMessage metni kırpar, boş bağlantıları null yazar", async () => {
    mockDb.respond("from:chat_group_messages", { data: row("9") });
    const m = await sendGroupMessage("g1", "  merhaba ", true);
    expect(m.id).toBe("9");
    expect(mockDb.call("from:chat_group_messages").first("insert")).toEqual({
      group_id: "g1",
      body: "merhaba",
      has_spoiler: true,
      meme_id: null,
      media_id: null,
    });
  });
});

it("markGroupRead kendi üyeliğini ve bu grubun okunmamış bildirimlerini günceller", async () => {
  await markGroupRead("g1", "me");
  expect(mockDb.call("from:chat_group_members").args("eq")).toEqual([
    ["group_id", "g1"],
    ["user_id", "me"],
  ]);
  const n = mockDb.call("from:notifications");
  expect(n.args("eq")).toEqual([
    ["user_id", "me"],
    ["url", "/group/g1"],
  ]);
  expect(n.args("is")).toEqual([["read_at", null]]);
});

it("getGroupSeen kullanıcı → son okuma eşlemesi", async () => {
  mockDb.respond("rpc:group_seen", { data: [{ user_id: "a", last_read_at: "t1" }] });
  expect(await getGroupSeen("g1")).toEqual(new Map([["a", "t1"]]));
});

it("sendGroupMessage yanıtlanan mesajı yazar", async () => {
  mockDb.respond("from:chat_group_messages", { data: { id: "x", sender_id: "me", body: "s", reply_to: "m1" } });
  const m = await sendGroupMessage("g1", "s", false, undefined, undefined, undefined, "m1");
  expect(m.replyTo).toBe("m1");
  expect(mockDb.call("from:chat_group_messages").first("insert")).toMatchObject({ reply_to: "m1" });
});

it("kurucu herkesi, yönetici yalnızca üyeleri ve ayrılmışları yönetir", () => {
  expect([canModerate("owner", "admin"), canModerate("admin", "member"), canModerate("admin", undefined)]).toEqual([
    true,
    true,
    true,
  ]);
  expect([canModerate("admin", "admin"), canModerate("admin", "owner"), canModerate("member", "member")]).toEqual([
    false,
    false,
    false,
  ]);
});

it("yöneticilik işlemleri sunucu fonksiyonlarına gider", async () => {
  await setGroupAdmin("g1", "u1", true);
  await removeGroupMessage("m1");
  await disbandGroup("g1");
  expect(mockDb.call("rpc:set_group_admin").first("rpc")).toEqual({ p_group: "g1", p_user: "u1", p_admin: true });
  expect(mockDb.call("rpc:remove_group_message").first("rpc")).toEqual({ p_id: "m1" });
  expect(mockDb.call("rpc:disband_group").first("rpc")).toEqual({ p_group: "g1" });
});
