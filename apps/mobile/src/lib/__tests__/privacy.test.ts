import type { FeedItem } from "@momenta/shared";

import {
  canCommentOn,
  follow,
  getRelation,
  getUserByUsername,
  listFollowRequests,
  postStats,
  setCommentPermission,
  setPrivateAccount,
  unfollow,
} from "@/lib/social";

// Supabase saplaması: rpc yanıtı ve tablo başına sorgu sonucu testte ayarlanır; zincirin çağrıları kaydedilir.
type Result = { data?: unknown; error?: unknown };
const mockRpc = jest.fn((..._a: unknown[]): Promise<Result> => Promise.resolve({ data: null, error: null }));
const mockTables: Record<string, Result> = {};
const mockCalls: { table: string; op: string; args: unknown[] }[] = [];

jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: (table: string) => {
      const result = () => Promise.resolve({ data: null, error: null, ...mockTables[table] });
      const builder: Record<string, unknown> = {};
      for (const op of ["select", "eq", "delete", "insert", "neq", "or", "limit"]) {
        builder[op] = (...args: unknown[]) => {
          mockCalls.push({ table, op, args });
          return builder;
        };
      }
      builder.maybeSingle = result;
      builder.then = (ok: (v: Result) => unknown, fail: (e: unknown) => unknown) => result().then(ok, fail);
      return builder;
    },
  },
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: null, error: null });
  for (const k of Object.keys(mockTables)) delete mockTables[k];
  mockCalls.length = 0;
});

describe("follow", () => {
  it("gizli hesapta istek gönderildiğini döndürür", async () => {
    mockRpc.mockResolvedValue({ data: "requested", error: null });
    await expect(follow("me", "u2")).resolves.toBe("requested");
    expect(mockRpc).toHaveBeenCalledWith("follow_user", { p_target: "u2" });
  });

  it("açık hesapta doğrudan takip eder", async () => {
    mockRpc.mockResolvedValue({ data: "following", error: null });
    await expect(follow("me", "u2")).resolves.toBe("following");
  });

  it("sunucu hatasını iletir", async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error("engelli") });
    await expect(follow("me", "u2")).rejects.toThrow("engelli");
  });
});

describe("unfollow", () => {
  it("takibi siler ve bekleyen isteği geri çeker", async () => {
    await unfollow("me", "u2");
    const deleted = mockCalls.filter((c) => c.op === "delete").map((c) => c.table);
    expect(deleted.sort()).toEqual(["follow_requests", "follows"]);
  });

  it("istek silinemezse hata verir", async () => {
    mockTables.follow_requests = { error: new Error("yetki yok") };
    await expect(unfollow("me", "u2")).rejects.toThrow("yetki yok");
  });
});

describe("getRelation", () => {
  it("bekleyen isteği 'requested' olarak döndürür", async () => {
    mockTables.follow_requests = { data: { requester_id: "me" } };
    await expect(getRelation("me", "u2")).resolves.toEqual({
      following: false,
      blocked: false,
      muted: false,
      requested: true,
    });
  });
});

describe("getUserByUsername", () => {
  it("gizli hesap bilgisini taşır", async () => {
    mockTables.profiles = {
      data: { id: "u2", username: "ali", display_name: null, avatar_url: null, is_supporter: false, is_private: true },
    };
    await expect(getUserByUsername("ali")).resolves.toMatchObject({ id: "u2", isPrivate: true });
  });
});

describe("listFollowRequests", () => {
  it("satırları kişi ve tarih olarak döndürür", async () => {
    mockRpc.mockResolvedValue({
      data: [{ id: "u3", username: "ayse", display_name: "Ayşe", avatar_url: null, created_at: "2026-12-13" }],
      error: null,
    });
    await expect(listFollowRequests()).resolves.toEqual([
      {
        user: { id: "u3", username: "ayse", displayName: "Ayşe", avatarUrl: null },
        createdAt: "2026-12-13",
      },
    ]);
  });
});

describe("canCommentOn", () => {
  it("sunucunun cevabını döndürür", async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    await expect(canCommentOn("u2")).resolves.toBe(false);
    expect(mockRpc).toHaveBeenCalledWith("can_comment_on", { p_owner: "u2" });
  });

  it("sorgu başarısızsa kutuyu açık bırakır (sunucu yine denetler)", async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error("ağ") });
    await expect(canCommentOn("u2")).resolves.toBe(true);
  });
});

describe("ayarlar", () => {
  it("yorum iznini ve gizli hesabı kaydeder", async () => {
    await setCommentPermission("followers");
    await setPrivateAccount(true);
    expect(mockRpc).toHaveBeenCalledWith("set_comment_permission", { p_value: "followers" });
    expect(mockRpc).toHaveBeenCalledWith("set_private_account", { p_private: true });
  });

  it("kaydedilemezse hata verir", async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error("olmadı") });
    await expect(setPrivateAccount(false)).rejects.toThrow("olmadı");
  });
});

describe("postStats", () => {
  it("kilitli gönderiyi işaretler", async () => {
    mockRpc.mockImplementation((_fn: unknown, args: unknown) =>
      Promise.resolve({
        data: ((args as { p_items: { k: string }[] }).p_items ?? []).map((i) => ({
          k: i.k,
          likes: 2,
          liked: false,
          reposts: 0,
          reposted: false,
          locked: true,
        })),
        error: null,
      }),
    );
    const item = { kind: "post", post: { id: "p1" }, user: { id: "u2" } } as unknown as FeedItem;
    await expect(postStats(item)).resolves.toEqual({
      likes: 2,
      liked: false,
      reposts: 0,
      reposted: false,
      locked: true,
    });
  });
});
