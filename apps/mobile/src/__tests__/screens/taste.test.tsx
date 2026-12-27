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
  useLocalSearchParams: () => ({ first: mockFirst }),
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
const mockShelves = () => [
  { key: "movies", items: [{ id: "m1", type: "movie", title: "Dune", posterUrl: null }] },
  { key: "novels", items: [{ id: "n1", type: "novel", title: "Overlord", posterUrl: null }] },
  { key: "podcasts", items: [{ id: "p1", type: "podcast", title: "Rest Is History", posterUrl: null }] },
];
const mockPicks = jest.fn((_hidden: Set<string>): Promise<unknown> => Promise.resolve(mockShelves()));
jest.mock("@/lib/popular-picks", () => ({ getPopularPicks: (h: Set<string>) => mockPicks(h) }));
const mockSuggestions = jest.fn((): Promise<unknown> => Promise.resolve([]));
jest.mock("@/lib/suggestions", () => ({ getSuggestions: () => mockSuggestions() }));
const mockTrack = jest.fn();
jest.mock("@/lib/usage", () => ({ trackEvent: (e: string) => mockTrack(e) }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
let mockFirst: string | undefined;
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

describe("ilk giriş", () => {
  const five = Array.from({ length: 8 }, (_, i) => ({
    id: `f${i}`,
    type: "movie",
    title: `Film ${i}`,
    posterUrl: null,
  }));
  const pick = async (title: string) => fireEvent.press(screen.getAllByText(title).at(-1)!);

  beforeEach(() => {
    mockFirst = "1";
    mockPicks.mockResolvedValueOnce([{ key: "movies", items: five }]);
  });

  it("seçince kütüphane ve sana özel öneriler gelir; öneriye dokununca sıraya eklenir", async () => {
    mockSuggestions.mockResolvedValueOnce([
      { id: "s1", type: "movie", title: "Öneri", posterUrl: null },
      { id: "f0", type: "movie", title: "Zaten seçtiği", posterUrl: null },
    ]);
    await render(<TasteScreen />);
    await waitFor(() => expect(screen.getAllByText("Film 0").length).toBeGreaterThan(0));
    for (let i = 0; i < 4; i++) await pick(`Film ${i}`);
    expect(screen.getByText(t("taste.progress", { count: 4, goal: 5 }))).toBeTruthy();
    await pick("Film 4");
    await fireEvent.press(screen.getByText(t("common.continue")));
    await waitFor(() => expect(screen.getByText(t("taste.resultTitle"))).toBeTruthy());
    expect(mockTrack).toHaveBeenCalledWith("action:first.saved");
    expect(mockRouter.back).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("suggest-s1")).toBeTruthy());
    expect(screen.queryByTestId("suggest-f0")).toBeNull();
    await fireEvent.press(screen.getByTestId("suggest-s1"));
    expect(importLibraryEntries).toHaveBeenLastCalledWith([{ mediaId: "s1", status: "planned" }]);
    expect(screen.getByTestId("suggest-s1")).toBeSelected();
    // İkinci dokunuş yeniden kaydetmez.
    await fireEvent.press(screen.getByTestId("suggest-s1"));
    expect(importLibraryEntries).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByText(t("taste.resultDone")));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    // Arkadaş ekranı burada düğme: kendiliğinden bir daha açılmasın diye görülmüş sayılır.
    expect(mockPrompt).toHaveBeenCalledWith("u1");
  });

  it("beşten az seçen de devam eder; öneri gelmezse ekran takılmaz, arkadaş düğmesi çalışır", async () => {
    mockSuggestions.mockRejectedValueOnce(new Error("x"));
    await render(<TasteScreen />);
    await waitFor(() => expect(screen.getAllByText("Film 0").length).toBeGreaterThan(0));
    await pick("Film 0");
    await fireEvent.press(screen.getByText(t("taste.progress", { count: 1, goal: 5 })));
    await waitFor(() => expect(screen.getByText(t("taste.resultTitle"))).toBeTruthy());
    await waitFor(() => expect(screen.queryByText(t("taste.resultLoading"))).toBeNull());
    expect(screen.queryByText(t("taste.resultForYou"))).toBeNull();
    await fireEvent.press(screen.getByText(t("findFriends.title")));
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/find-friends", params: { first: "1" } }),
    );
  });

  it("raf altı eserle başlar, Daha fazla gerisini açar", async () => {
    await render(<TasteScreen />);
    await waitFor(() => expect(screen.getAllByText("Film 5").length).toBeGreaterThan(0));
    expect(screen.queryByText("Film 6")).toBeNull();
    await fireEvent.press(screen.getByTestId("more-movies"));
    expect(screen.getAllByText("Film 7").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("more-movies")).toBeNull();
  });

  it("tür seçerek başlamak isteyen tür ekranına geçer; atlayan sayılır", async () => {
    await render(<TasteScreen />);
    await fireEvent.press(screen.getByText(t("taste.byGenre")));
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/genres", params: { first: "1" } });
    await fireEvent.press(screen.getByText(t("taste.skip")));
    expect(mockTrack).toHaveBeenCalledWith("action:first.skipped");
  });
});

it("liste yüklenemezse söyler; arama yine açık", async () => {
  mockPicks.mockRejectedValueOnce(new Error("x"));
  await render(<TasteScreen />);
  await waitFor(() => expect(screen.getByText(t("taste.loadFailed"))).toBeTruthy());
  expect(screen.getByText(t("taste.search"))).toBeTruthy();
});
