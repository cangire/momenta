import type { FeedItem } from "@momenta/shared";

import { chatPostHref, getChatPost, sendPostToChat, type ChatPost } from "@/lib/chat-posts";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

beforeEach(() => mockDb.reset());

const row = (type: string, id: string) => ({
  post_type: type,
  post_id: id,
  user_id: "u1",
  username: "elif",
  display_name: null,
  avatar_url: null,
  media_id: "m1",
  media_type: "movie",
  media_title: "Dune",
  poster_url: null,
  status: null,
  rating: 9,
  title: null,
  body: "Harika",
  has_spoiler: true,
  image_url: null,
  meme: null,
});

it("yorum kişi + içerikle, gönderi kimliğiyle gönderilir", async () => {
  const base = { user: { id: "u1" }, media: { id: "m1" } };
  await sendPostToChat({ kind: "group", id: "g1" }, { ...base, kind: "review" } as FeedItem);
  await sendPostToChat({ kind: "group", id: "g1" }, { ...base, kind: "post", post: { id: "p1" } } as FeedItem);
  expect(mockDb.call("rpc:send_post_to_chat").first("rpc")).toEqual({
    p_group: "g1",
    p_type: "review",
    p_id: null,
    p_user: "u1",
    p_media: "m1",
  });
  expect(mockDb.call("rpc:send_post_to_chat", 1).first("rpc")).toMatchObject({ p_type: "post", p_id: "p1" });
});

it("kişiye gönderilir; açılacak sohbetin kimliği döner", async () => {
  mockDb.respond("rpc:send_post_to_person", { data: "r1" });
  const item = { kind: "post", post: { id: "p1" }, user: {}, media: {} } as FeedItem;
  await expect(sendPostToChat({ kind: "person", id: "u2" }, item)).resolves.toBe("r1");
  expect(mockDb.call("rpc:send_post_to_person").first("rpc")).toMatchObject({ p_to: "u2", p_type: "post", p_id: "p1" });
});

it("gönderme hatası fırlatılır", async () => {
  mockDb.respond("rpc:send_post_to_chat", { error: { message: "Bu paylaşım artık görünmüyor" } });
  await expect(
    sendPostToChat({ kind: "group", id: "g1" }, { kind: "post", post: { id: "p1" }, user: {}, media: {} } as FeedItem),
  ).rejects.toMatchObject({ message: "Bu paylaşım artık görünmüyor" });
});

it("aynı anda istenen kartlar tek istekte gelir; dönmeyen paylaşım null", async () => {
  mockDb.respond("rpc:chat_posts", { data: [row("review", "r1")] });
  const [a, b] = await Promise.all([
    getChatPost({ type: "review", id: "r1" }),
    getChatPost({ type: "post", id: "gizli" }),
  ]);
  expect(a).toMatchObject({ body: "Harika", rating: 9, hasSpoiler: true, media: { title: "Dune" } });
  expect(b).toBeNull();
  expect(mockDb.call("rpc:chat_posts").first("rpc")).toEqual({
    p_items: [
      { t: "review", id: "r1" },
      { t: "post", id: "gizli" },
    ],
  });
});

it("bağlantı hatası 'görünmüyor' sayılmaz, reddedilir", async () => {
  mockDb.respond("rpc:chat_posts", { error: { message: "network" } });
  await expect(getChatPost({ type: "review", id: "r1" })).rejects.toMatchObject({ message: "network" });
});

it("kart paylaşımın sayfasına gider; kütüphane kaydı olmayan yorum içerik sayfasına", () => {
  const p = { type: "review", id: "r1", user: { id: "u1" }, media: { id: "m1" }, status: "completed" } as ChatPost;
  expect(chatPostHref(p)).toEqual({ pathname: "/activity", params: { user: "u1", media: "m1" } });
  expect(chatPostHref({ ...p, status: null })).toEqual({ pathname: "/media/[id]", params: { id: "m1" } });
  expect(chatPostHref({ ...p, type: "list", id: "l1" })).toEqual({ pathname: "/list/[id]", params: { id: "l1" } });
  expect(chatPostHref({ ...p, media: null })).toBeNull();
});
