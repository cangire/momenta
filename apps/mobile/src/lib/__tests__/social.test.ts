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

describe("suggestPeople", () => {
  it("suggest_people RPC'sini sınırla çağırır, satırları kullanıcı özetine çevirir", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { supabase } = require("@/lib/supabase");
    const rpc = jest.fn(() =>
      Promise.resolve({
        data: [
          { id: "u2", username: "ali", display_name: "Ali", avatar_url: null, common: 3 },
          { id: "u3", username: "su", common: 1, reason: { kind: "title", type: "game", value: "GTA VI", now: true } },
          { id: "u4", username: "ece", common: 0, reason: { kind: "yeni-tür", type: "game", value: "x" } },
        ],
        error: null,
      }),
    );
    supabase.rpc = rpc;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { suggestPeople } = require("@/lib/social");
    const people = await suggestPeople(5);
    // Eski sunucu neden göndermez; bilinmeyen neden türü yok sayılır.
    expect(people[0]).toEqual({
      id: "u2",
      username: "ali",
      displayName: "Ali",
      avatarUrl: null,
      common: 3,
      reason: null,
    });
    expect(people[1].reason).toEqual({ kind: "title", type: "game", value: "GTA VI", now: true });
    expect(people[2].reason).toBeNull();
    expect(rpc).toHaveBeenCalledWith("suggest_people", { p_limit: 5 });
  });
  it("hata fırlatır", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { supabase } = require("@/lib/supabase");
    supabase.rpc = jest.fn(() => Promise.resolve({ data: null, error: new Error("x") }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { suggestPeople } = require("@/lib/social");
    await expect(suggestPeople()).rejects.toThrow("x");
  });
});
