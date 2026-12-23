import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import TasteScreen from "@/app/(app)/taste";
import { t } from "@/lib/i18n";
import { importLibraryEntries } from "@/lib/library";

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockHrefs: string[] = [];
let mockFirst: string | undefined;
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ first: mockFirst }),
  get router() {
    return mockRouter;
  },
  Link: ({ href, children }: { href: string; children: unknown }) => {
    mockHrefs.push(href);
    return children;
  },
}));
jest.mock("@/components/media-link-picker", () => ({
  MediaSearchSheet: ({ onPick }: { onPick: (m: unknown) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text onPress={() => onPick({ id: "x9", type: "movie", title: "Aranan", posterUrl: null })}>sonuç</Text>;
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
              { key: "novels", items: [{ id: "n1", type: "novel", title: "Overlord", posterUrl: null }] },
              { key: "podcasts", items: [{ id: "p1", type: "podcast", title: "Rest Is History", posterUrl: null }] },
              { key: "unknown", items: [] },
            ],
          },
        }),
    },
  },
}));
jest.mock("@/lib/library", () => ({ importLibraryEntries: jest.fn(() => Promise.resolve()) }));
let mockHiddenTypes: string[] = [];
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: { user: { id: "u1" } }, profile: { hidden_types: mockHiddenTypes } }),
}));
const mockPrompt = jest.fn((_userId: string) => Promise.resolve(false));
jest.mock("@/lib/find-friends", () => ({ takeFindFriendsPrompt: (id: string) => mockPrompt(id) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockHrefs.length = 0;
  mockHiddenTypes = [];
  mockFirst = undefined;
});

it("ilk girişte kapatılan türlerin rafları ve aktarma kısa yolu gelmez", async () => {
  mockHiddenTypes = ["novel", "podcast", "music"];
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getAllByText("Dune").length).toBeGreaterThan(0));
  expect(screen.queryByText("Overlord")).toBeNull();
  expect(screen.queryByText("Rest Is History")).toBeNull();
  expect(screen.queryByText(t("taste.novels"))).toBeNull();
  expect(screen.queryByText(t("taste.podcasts"))).toBeNull();
  expect(mockHrefs).toContain("/video-import");
  expect(mockHrefs).not.toContain("/music-import");
});

it("türler kapatılmadıysa hepsini gösterir", async () => {
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getAllByText("Overlord").length).toBeGreaterThan(0));
  expect(screen.getAllByText("Rest Is History").length).toBeGreaterThan(0);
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
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/find-friends", params: { first: "1" } }),
  );
  expect(mockPrompt).toHaveBeenCalledWith("u1");
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it("zevk seçimini atlayan yeni kullanıcı da Arkadaşlarını bul'u görür", async () => {
  mockPrompt.mockResolvedValueOnce(true);
  await render(<TasteScreen />);
  await fireEvent.press(screen.getByText(t("taste.skip")));
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/find-friends", params: { first: "1" } }),
  );
});

it("ilk girişte beş seçime kadar kaydetmez, kaç tane kaldığını söyler", async () => {
  mockFirst = "1";
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getAllByText("Dune").length).toBeGreaterThan(0));
  await fireEvent.press(screen.getAllByText("Dune").at(-1)!);
  await fireEvent.press(screen.getByText(t("taste.pickMore", { count: 4 })));
  expect(importLibraryEntries).not.toHaveBeenCalled();
  // Geçmek hep serbest.
  await fireEvent.press(screen.getByText(t("taste.skip")));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
});

it("hiç seçmeden kaydedilmez", async () => {
  await render(<TasteScreen />);
  await fireEvent.press(screen.getByText(t("taste.pickSome")));
  expect(importLibraryEntries).not.toHaveBeenCalled();
});

it("listede olmayan aranıp eklenir", async () => {
  await render(<TasteScreen />);
  await fireEvent.press(screen.getByText(t("taste.search")));
  await fireEvent.press(screen.getByText("sonuç"));
  expect(screen.getByText(t("taste.found"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("taste.saveLoved", { count: 1 })));
  await waitFor(() =>
    expect(importLibraryEntries).toHaveBeenCalledWith([{ mediaId: "x9", status: "completed", rating: 9 }]),
  );
});
