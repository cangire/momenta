import { inAppPath, shareUrl, SHARE_BASE_URL } from "@/lib/share";

describe("shareUrl", () => {
  it("herkese açık /s/<tür>/<id> bağlantısı üretir", () => {
    expect(shareUrl("list", "abc")).toBe(`${SHARE_BASE_URL}/s/list/abc`);
  });
  it("kimliği URL için kodlar", () => {
    expect(shareUrl("user", "a b/ç")).toBe(`${SHARE_BASE_URL}/s/user/a%20b%2F%C3%A7`);
  });
  it("varsayılan olarak mymomenta.app'teki hafif paylaşım sayfası", () => {
    if (!process.env.EXPO_PUBLIC_SHARE_URL) expect(SHARE_BASE_URL).toBe("https://mymomenta.app");
  });
  it("taban adres sonda eğik çizgi taşımaz", () => {
    expect(SHARE_BASE_URL.endsWith("/")).toBe(false);
  });
});

describe("inAppPath", () => {
  it("her paylaşım türü uygulamadaki sayfaya gider", () => {
    expect(inAppPath("user", "can")).toEqual({ pathname: "/user/[username]", params: { username: "can" } });
    expect(inAppPath("list", "1")).toEqual({ pathname: "/list/[id]", params: { id: "1" } });
    expect(inAppPath("creation", "2")).toEqual({ pathname: "/creation/[id]", params: { id: "2" } });
    expect(inAppPath("group", "k1")).toEqual({ pathname: "/join/[code]", params: { code: "k1" } });
    expect(inAppPath("meme", "3")).toEqual({ pathname: "/meme/[id]", params: { id: "3" } });
  });
});
