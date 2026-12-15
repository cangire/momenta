import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { exchangeCodeOnce, lastSignInProvider, parseAuthReturn, saveAppleToken, signInWithProvider } from "@/lib/oauth";

const mockAuth = {
  exchangeCodeForSession: jest.fn(),
  signInWithOAuth: jest.fn(),
};
const mockRpc = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: {
    get auth() {
      return mockAuth;
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("expo-linking", () => ({ createURL: (path: string) => `momenta://${path}` }));
jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn() }));

const appleSession = (token?: string) =>
  ({ user: { app_metadata: { provider: "apple" } }, provider_refresh_token: token }) as never;

beforeEach(() => {
  jest.clearAllMocks();
  mockRpc.mockResolvedValue({ error: null });
  Platform.OS = "ios";
});

describe("parseAuthReturn", () => {
  it("kodu ya da sağlayıcı hatasını sorgu / # kısmından alır", () => {
    expect(parseAuthReturn("momenta://auth-callback?code=abc")).toEqual({ code: "abc", error: null });
    expect(parseAuthReturn("https://x.app/auth-callback?code=abc#")).toEqual({ code: "abc", error: null });
    expect(parseAuthReturn("momenta://auth-callback#error=access_denied&error_description=Iptal")).toEqual({
      code: null,
      error: "Iptal",
    });
    expect(parseAuthReturn("momenta://auth-callback")).toEqual({ code: null, error: null });
  });
});

describe("exchangeCodeOnce", () => {
  it("aynı kodu bir kez gönderir (Android'de dönüş iki yere düşebilir)", async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
    const [a, b] = await Promise.all([exchangeCodeOnce("same-1"), exchangeCodeOnce("same-1")]);
    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it("geçersiz kodda false", async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: { message: "bad" } });
    expect(await exchangeCodeOnce("bad-1")).toBe(false);
  });

  it("Apple ile girişte yenileme anahtarını saklar", async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: appleSession("r.tok") }, error: null });
    expect(await exchangeCodeOnce("apple-1")).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("save_apple_token", { p_token: "r.tok" });
  });
});

describe("saveAppleToken", () => {
  it("Apple dışı girişte ya da anahtar yoksa bir şey yazmaz", async () => {
    await saveAppleToken({ user: { app_metadata: { provider: "google" } }, provider_refresh_token: "x" } as never);
    await saveAppleToken(appleSession(undefined));
    await saveAppleToken(null);
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe("signInWithProvider", () => {
  it("telefonda uygulama içi tarayıcıyı açar, dönüşteki kodla oturum açar", async () => {
    mockAuth.signInWithOAuth.mockResolvedValue({ data: { url: "https://supabase/authorize" }, error: null });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
      type: "success",
      url: "momenta://auth-callback?code=c-ios",
    });
    mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await signInWithProvider("google")).toBe("ok");
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: "momenta://auth-callback", skipBrowserRedirect: true },
    });
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
      "https://supabase/authorize",
      "momenta://auth-callback",
    );
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith("c-ios");
  });

  it("kullanıcı vazgeçerse cancelled, kod yoksa error", async () => {
    mockAuth.signInWithOAuth.mockResolvedValue({ data: { url: "https://supabase/authorize" }, error: null });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({ type: "cancel" });
    expect(await signInWithProvider("apple")).toBe("cancelled");
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: "success",
      url: "momenta://auth-callback#error=access_denied",
    });
    expect(await signInWithProvider("apple")).toBe("error");
  });

  it("web'de sayfayı sağlayıcıya yönlendirir (tarayıcı penceresi açmaz)", async () => {
    Platform.OS = "web";
    mockAuth.signInWithOAuth.mockResolvedValue({ data: { url: "https://supabase/authorize" }, error: null });
    expect(await signInWithProvider("google")).toBe("ok");
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: "momenta://auth-callback" },
    });
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it("Supabase hata verirse error", async () => {
    mockAuth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: { message: "provider disabled" } });
    expect(await signInWithProvider("google")).toBe("error");
  });
});

describe("lastSignInProvider", () => {
  it("e-postayla açılmış hesaba bağlanan Apple girişini tanır (app_metadata.provider 'email' kalır)", () => {
    const session = {
      provider_refresh_token: "r.linked",
      user: {
        app_metadata: { provider: "email" },
        identities: [
          { provider: "email", created_at: "2026-11-26T19:26:07Z", last_sign_in_at: "2026-11-26T19:26:07Z" },
          { provider: "google", created_at: "2026-12-15T17:11:57Z", last_sign_in_at: "2026-12-15T17:11:57Z" },
          { provider: "apple", created_at: "2026-12-15T17:32:09Z", last_sign_in_at: "2026-12-15T17:32:09Z" },
        ],
      },
    } as never;
    expect(lastSignInProvider(session)).toBe("apple");
  });

  it("kimlik listesi yoksa ilk açılış yöntemine döner", () => {
    expect(lastSignInProvider({ user: { app_metadata: { provider: "google" } } } as never)).toBe("google");
  });

  it("bağlı hesapta Apple ile girişte anahtar saklanır", async () => {
    await saveAppleToken({
      provider_refresh_token: "r.linked",
      user: {
        app_metadata: { provider: "email" },
        identities: [
          { provider: "email", last_sign_in_at: "2026-11-26T19:26:07Z" },
          { provider: "apple", last_sign_in_at: "2026-12-15T17:32:09Z" },
        ],
      },
    } as never);
    expect(mockRpc).toHaveBeenCalledWith("save_apple_token", { p_token: "r.linked" });
  });
});
