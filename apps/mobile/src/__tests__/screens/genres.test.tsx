import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import GenresScreen from "@/app/(app)/genres";
import { t } from "@/lib/i18n";

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
let mockFirst: string | undefined;
let mockHidden: string[] = [];
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ first: mockFirst }),
  get router() {
    return mockRouter;
  },
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: { user: { id: "u1" } }, profile: { hidden_types: mockHidden } }),
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
const mockPrompt = jest.fn((_id: string) => Promise.resolve(false));
jest.mock("@/lib/find-friends", () => ({ takeFindFriendsPrompt: (id: string) => mockPrompt(id) }));
const mockRpc = jest.fn((_n: string, _a: unknown) => Promise.resolve({ error: null as Error | null }));
const mockSaved = jest.fn(() => Promise.resolve({ data: [] as unknown[] | null, error: null as Error | null }));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: (n: string, a: unknown) => mockRpc(n, a),
    from: () => ({ select: () => ({ eq: () => mockSaved() }) }),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFirst = "1";
  mockHidden = [];
});

const pick = async (...ids: string[]) => {
  for (const id of ids) await fireEvent.press(screen.getByTestId(id));
};

it("ilk girişte üç türden sonra kaydeder ve Arkadaşlarını bul'a geçer", async () => {
  mockPrompt.mockResolvedValueOnce(true);
  await render(<GenresScreen />);
  await pick("video:Korku", "game:Yarış");
  await fireEvent.press(screen.getByText(t("genrePicks.pickMore", { count: 1 })));
  expect(mockRpc).not.toHaveBeenCalled();
  await pick("book:Polisiye");
  await fireEvent.press(screen.getByText(t("common.continue")));
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/find-friends", params: { first: "1" } }),
  );
  expect(mockRpc).toHaveBeenCalledWith("set_my_genres", {
    p_genres: [
      { type: "movie", genre: "Korku" },
      { type: "game", genre: "Yarış" },
      { type: "book", genre: "Polisiye" },
    ],
  });
});

it("ikinci dokunuş seçimi kaldırır; geçmek hep serbest ve bir şey kaydetmez", async () => {
  await render(<GenresScreen />);
  await pick("video:Korku", "video:Korku");
  expect(screen.getByText(t("genrePicks.pickMore", { count: 3 }))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("taste.skip")));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(mockRpc).not.toHaveBeenCalled();
});

it("içerik türlerinin çoğunu kapatan kullanıcı da devam edebilir", async () => {
  mockHidden = ["movie", "tv", "anime", "manga", "novel", "game", "book"];
  await render(<GenresScreen />);
  await fireEvent.press(screen.getByText(t("common.continue")));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
});

it("sonradan açınca kayıtlı seçim gelir, değiştirilip kaydedilir", async () => {
  mockFirst = undefined;
  mockSaved.mockResolvedValueOnce({ data: [{ type: "game", genre: "Yarış" }], error: null });
  await render(<GenresScreen />);
  await waitFor(() => expect(screen.getByTestId("game:Yarış")).toBeSelected());
  await pick("game:Spor");
  await fireEvent.press(screen.getByText(t("common.save")));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(mockRpc).toHaveBeenCalledWith("set_my_genres", {
    p_genres: [
      { type: "game", genre: "Spor" },
      { type: "game", genre: "Yarış" },
    ],
  });
  expect(mockPrompt).not.toHaveBeenCalled();
});

it("kayıtlı seçim yüklenemezse eskisinin üstüne yazmaz", async () => {
  mockFirst = undefined;
  mockSaved.mockResolvedValueOnce({ data: null, error: new Error("x") });
  await render(<GenresScreen />);
  await waitFor(() => expect(screen.getByText(t("genrePicks.loadFailed"))).toBeTruthy());
  await pick("game:Spor");
  await fireEvent.press(screen.getByText(t("common.save")));
  expect(mockRpc).not.toHaveBeenCalled();
});

it("kaydedilemezse söyler, ekranda kalır", async () => {
  mockRpc.mockResolvedValueOnce({ error: new Error("x") });
  await render(<GenresScreen />);
  await pick("video:Korku", "game:Yarış", "book:Polisiye");
  await fireEvent.press(screen.getByText(t("common.continue")));
  await waitFor(() => expect(screen.getByText(t("taste.saveFailed"))).toBeTruthy());
  expect(mockRouter.back).not.toHaveBeenCalled();
});
