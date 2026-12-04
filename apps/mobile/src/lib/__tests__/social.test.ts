import type { FeedItem } from "@momenta/shared";

import { appendFeed, postKey, postTarget } from "@/lib/social";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const user = { id: "u1" } as FeedItem["user"];
const media = { id: "m1" } as FeedItem["media"];
/** Akış öğesi: varsayılan kütüphane gönderisi, testin gerektirdiği alanlar üzerine yazılır. */
const make = (p: Record<string, unknown>) =>
  ({ kind: "library", user, media, at: "2026-01-01", ...p }) as unknown as FeedItem;

describe("postKey", () => {
  it("kütüphane / inceleme gönderisi kullanıcı + içerikten", () => {
    expect(postKey(make({ kind: "library" }))).toBe("library:u1:m1");
    expect(postKey(make({ kind: "review" }))).toBe("review:u1:m1");
  });
  it("anlık, eser, liste, gönderi kendi kimliğiyle", () => {
    expect(postKey(make({ kind: "meme", meme: { id: "x" } }))).toBe("meme:x");
    expect(postKey(make({ kind: "creation", creation: { id: "c" } }))).toBe("creation:c");
    expect(postKey(make({ kind: "list", list: { id: "l" } }))).toBe("list:l");
    expect(postKey(make({ kind: "post", post: { id: "p" } }))).toBe("post:p");
  });
});

describe("postTarget", () => {
  it("kimliği olan türler id taşır", () => {
    expect(postTarget(make({ kind: "post", post: { id: "p" } }))).toEqual({ t: "post", id: "p" });
    expect(postTarget(make({ kind: "meme", meme: { id: "x" } }))).toEqual({ t: "meme", id: "x" });
  });
  it("kütüphane gönderisi kullanıcı + içerik taşır", () => {
    expect(postTarget(make({ kind: "library" }))).toEqual({ t: "library", u: "u1", m: "m1" });
  });
});

describe("appendFeed", () => {
  it("aynı gönderiyi ikinci kez eklemez, sırayı korur", () => {
    const a = make({ kind: "post", post: { id: "1" } });
    const b = make({ kind: "post", post: { id: "2" } });
    const aAgain = make({ kind: "post", post: { id: "1" } });
    expect(appendFeed([a], [aAgain, b]).map(postKey)).toEqual(["post:1", "post:2"]);
  });
});
