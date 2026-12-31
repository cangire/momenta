import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import {
  exchangeCodeOnce,
  parseAuthReturn,
  rememberProvider,
  saveAppleToken,
  signInWithProvider,
  takeProvider,
} from "@/lib/oauth";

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

  it("Apple düğmesiyle başlayan girişte yenileme anahtarını saklar", async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: appleSession("r.tok") }, error: null });
    rememberProvider("apple");
    expect(await exchangeCodeOnce("apple-1")).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("save_apple_token", { p_token: "r.tok" });
  });

  it("Google ya da e-posta onayında Apple anahtarı yazılmaz (oturumda Apple bağlı olsa da)", async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValue({ data: { session: appleSession("r.google") }, error: null });
    rememberProvider("google");
    await exchangeCodeOnce("google-1");
    await exchangeCodeOnce("email-1");
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe("takeProvider", () => {
  it("not tek kullanımlık; web'de sayfa yönlenmesinden sonra sessionStorage'dan okunur", () => {
    rememberProvider("apple");
    expect(takeProvider()).toBe("apple");
    expect(takeProvider()).toBeNull();
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    Object.defineProperty(globalThis, "sessionStorage", { value: store, configurable: true });
    try {
      Platform.OS = "web";
      rememberProvider("apple");
      expect(data.get("momenta:oauth-provider")).toBe("apple");
      // Sayfa sağlayıcıya gidip döndü: bellek sıfırlandı, not sessionStorage'da.
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        (require("react-native") as typeof import("react-native")).Platform.OS = "web";
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fresh = require("@/lib/oauth") as typeof import("@/lib/oauth");
        expect(fresh.takeProvider()).toBe("apple");
      });
      expect(data.has("momenta:oauth-provider")).toBe(false);
    } finally {
      delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
    }
  });
});

describe("saveAppleToken", () => {
  it("anahtar yoksa ya da oturum yoksa bir şey yazmaz", async () => {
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
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: "success",
      url: "momenta://auth-callback?error=access_denied&error_description=User+is+banned",
    });
    expect(await signInWithProvider("apple")).toBe("closed");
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
