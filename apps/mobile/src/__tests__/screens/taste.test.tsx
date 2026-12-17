import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import TasteScreen from "@/app/(app)/taste";
import { t } from "@/lib/i18n";
import { importLibraryEntries } from "@/lib/library";

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockHrefs: string[] = [];
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  Link: ({ href, children }: { href: string; children: unknown }) => {
    mockHrefs.push(href);
    return children;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    functions: {
      invoke: () =>
        Promise.resolve({
          data: {
            shelves: [
              { key: "movies", items: [{ id: "m1", type: "movie", title: "Dune", posterUrl: null }] },
              { key: "unknown", items: [] },
            ],
          },
        }),
    },
  },
}));
jest.mock("@/lib/library", () => ({ importLibraryEntries: jest.fn(() => Promise.resolve()) }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } } }) }));
const mockPrompt = jest.fn((_userId: string) => Promise.resolve(false));
jest.mock("@/lib/find-friends", () => ({ takeFindFriendsPrompt: (id: string) => mockPrompt(id) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockHrefs.length = 0;
});

it("aktarma kısa yollarını gösterir", async () => {
  await render(<TasteScreen />);
  expect(screen.getByText(t("taste.importLead"))).toBeTruthy();
  expect(mockHrefs).toEqual(expect.arrayContaining(["/video-import", "/music-import"]));
});

it("seçilenleri sevdim olarak kaydeder ve geldiği yere döner", async () => {
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getAllByText("Dune").length).toBeGreaterThan(0));
  await fireEvent.press(screen.getAllByText("Dune").at(-1)!);
  await fireEvent.press(screen.getByText(t("taste.saveLoved", { count: 1 })));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(importLibraryEntries).toHaveBeenCalledWith([{ mediaId: "m1", status: "completed", rating: 9 }]);
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

it("geri gidilecek yer yoksa ana sayfaya geçer", async () => {
  mockRouter.canGoBack.mockReturnValueOnce(false);
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getAllByText("Dune").length).toBeGreaterThan(0));
  await fireEvent.press(screen.getAllByText("Dune").at(-1)!);
  await fireEvent.press(screen.getByText(t("taste.saveLoved", { count: 1 })));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
});

it("yeni kullanıcıda kaydettikten sonra bir kez Arkadaşlarını bul'a geçer", async () => {
  mockPrompt.mockResolvedValueOnce(true);
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getAllByText("Dune").length).toBeGreaterThan(0));
  await fireEvent.press(screen.getAllByText("Dune").at(-1)!);
  await fireEvent.press(screen.getByText(t("taste.saveLoved", { count: 1 })));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/find-friends"));
  expect(mockPrompt).toHaveBeenCalledWith("u1");
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it("zevk seçimini atlayan yeni kullanıcı da Arkadaşlarını bul'u görür", async () => {
  mockPrompt.mockResolvedValueOnce(true);
  await render(<TasteScreen />);
  await fireEvent.press(screen.getByText(t("taste.skip")));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/find-friends"));
});
