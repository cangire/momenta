import { act, screen } from "@testing-library/react-native";
import Constants from "expo-constants";
import { renderRouter } from "expo-router/testing-library";
import type { ReactElement } from "react";
import { Linking, Text } from "react-native";

import RootLayout from "../app/_layout";

type Auth = { loading: boolean; session: unknown; profile: unknown; addingAccount: boolean };
let mockAuth: Auth;
let mockListeners: (() => void)[] = [];
jest.mock("@/providers/auth-provider", () => {
  const { useEffect, useReducer } = jest.requireActual("react");
  return {
    AuthProvider: ({ children }: { children: unknown }) => children,
    useAuth: () => {
      const [, bump] = useReducer((x: number) => x + 1, 0);
      useEffect(() => {
        mockListeners.push(bump);
        return () => {
          mockListeners = mockListeners.filter((l) => l !== bump);
        };
      }, []);
      return mockAuth;
    },
  };
});
jest.mock("@/providers/locale-provider", () => ({ LocaleProvider: ({ children }: { children: unknown }) => children }));
jest.mock("@/lib/sentry", () => ({
  initSentry: () => {},
  setSentryUser: () => {},
  Sentry: { wrap: (c: unknown) => c },
}));
jest.mock("@/lib/widget-sync", () => ({ useWidgetSync: () => {} }));
jest.mock("@/lib/shake", () => ({ useShakeToFeedback: () => {} }));
jest.mock("@/lib/orientation", () => ({ lockPortrait: () => {} }));
jest.mock("@/lib/supabase", () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock("@/lib/usage", () => ({
  flushEvents: async () => {},
  screenEventName: () => "x",
  trackDailyOpen: async () => {},
  trackEvent: () => {},
}));

const OUT: Auth = { loading: false, session: null, profile: null, addingAccount: false };
const LOADING: Auth = { ...OUT, loading: true, session: { user: { id: "u" } } };
const NO_PROFILE: Auth = { ...LOADING, loading: false };
const IN: Auth = { ...NO_PROFILE, profile: { id: "u", age_band: "13+" } };

const page = (name: string) =>
  function Page() {
    return <Text>{name}</Text>;
  };
const open = (initialUrl = "/") =>
  renderRouter(
    {
      _layout: { default: RootLayout as () => ReactElement },
      "sign-in": page("giriş"),
      "auth-callback": page("dönüş"),
      onboarding: page("ad seç"),
      "age-check": page("yaş"),
      "(app)/index": page("ana sayfa"),
      kvkk: page("kvkk metni"),
      privacy: page("gizlilik"),
      legal: page("yasal"),
      "delete-account": page("hesap silme"),
      "join/[code]": page("davet"),
    },
    { initialUrl },
  );
const go = async (a: Auth) => {
  await act(async () => {
    mockAuth = a;
    mockListeners.forEach((l) => l());
  });
  await act(async () => {});
};

it.each([
  ["giriş", [OUT, LOADING, IN], "ana sayfa"],
  ["profil geç gelirse", [OUT, LOADING, NO_PROFILE, IN], "ana sayfa"],
  ["yaş ekranından sonra", [OUT, NO_PROFILE, { ...IN, profile: { id: "u", age_band: null } }, IN], "ana sayfa"],
  ["açık oturum yenilenince", [LOADING, IN, LOADING, IN], "ana sayfa"],
  ["oturum açıkken profil düşüp gelince", [LOADING, IN, NO_PROFILE, IN], "ana sayfa"],
  ["çıkış", [LOADING, IN, OUT], "giriş"],
  ["hesap ekleyip vazgeçince", [LOADING, IN, { ...IN, addingAccount: true }, IN], "ana sayfa"],
] as [string, Auth[], string][])("%s: yasal metne düşülmez", async (_n, steps, expected) => {
  mockAuth = steps[0];
  await open();
  await act(async () => {});
  for (const s of steps.slice(1)) await go(s);
  expect(screen.getByText(expected)).toBeTruthy();
});

it.each([
  ["kapalıyken", OUT],
  ["açıkken", IN],
])("bağlantıyla açılan yasal metin yerinde kalır, oturum %s", async (_n, auth) => {
  // Test ortamında geliştirme sunucusunun adresi yok; Linking.parse onu ister.
  Object.assign(Constants.expoConfig ?? {}, { hostUri: "localhost:8081" });
  jest.spyOn(Linking, "getInitialURL").mockResolvedValueOnce("https://mymomenta.app/kvkk");
  mockAuth = auth;
  await open("/kvkk");
  await act(async () => {});
  expect(screen.getByText("kvkk metni")).toBeTruthy();
});
