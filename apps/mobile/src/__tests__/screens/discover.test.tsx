import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";

import DiscoverScreen from "@/app/(app)/discover";
import { t } from "@/lib/i18n";
import { libraryStatusLabel } from "@/lib/labels";

const mockHrefs: string[] = [];
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Link: ({ children, href }: { children: unknown; href: string }) => {
    mockHrefs.push(href);
    return children;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: jest.fn(), menu: null }) }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/components/add-to-list-button", () => ({ ListPickerSheet: () => null }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
const mockSaveEntries = jest.fn((..._args: unknown[]) => Promise.resolve());
jest.mock("@/lib/library", () => ({ saveLibraryEntries: (...a: unknown[]) => mockSaveEntries(...a) }));
jest.mock("@/components/media-row", () => ({
  MediaRow: ({ item }: { item: { title: string } }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>{item.title}</Text>;
  },
}));
jest.mock("@/lib/content-types", () => ({
  useHiddenTypes: () => new Set(),
  visibleTypes: () => ["movie", "tv", "anime", "article", "book"],
}));
const mockDiscover = jest.fn();
const mockSavedType = jest.fn(() => Promise.resolve(null as string | null));
const mockSaveType = jest.fn();
const mockSave = jest.fn();
jest.mock("@/lib/discover", () => ({
  ...jest.requireActual("@/lib/discover"),
  discover: (q: unknown) => mockDiscover(q),
  loadSavedProviders: () => Promise.resolve([8]),
  loadSavedType: () => mockSavedType(),
  saveType: (x: string) => mockSaveType(x),
  saveProviders: (ids: number[]) => mockSave(ids),
}));

/** Tür seçici: düğmeye bas, penceredeki türü seç. */
async function pickType(label: string) {
  await act(async () => fireEvent.press(screen.getByLabelText(/^Tür seç/)));
  await act(async () => fireEvent.press(screen.getAllByText(label).at(-1)!));
}

beforeEach(() => {
  mockDiscover.mockReset().mockResolvedValue({
    results: [],
    genreOptions: [],
    hasMore: false,
    providerOptions: [
      { id: 8, name: "Netflix", logoUrl: null },
      { id: 119, name: "Amazon Prime Video", logoUrl: null },
    ],
  });
  mockSave.mockReset();
});

it("filmde ülke ve platform süzgeci; kayıtlı platform (Netflix) seçili gelir", async () => {
  await render(<DiscoverScreen />);
  await act(async () => {});
  expect(screen.getByText(t("discover.countries.KR"))).toBeTruthy();
  expect(await screen.findByText("Netflix")).toBeTruthy();
  expect(screen.getByText(t("discover.platformCredit"))).toBeTruthy();
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ type: "movie", providers: [8] }));

  await act(async () => fireEvent.press(screen.getByText(t("discover.countries.KR"))));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ country: "KR", page: 1 }));

  await act(async () => fireEvent.press(screen.getByText("Prime Video")));
  expect(mockSave).toHaveBeenCalledWith([8, 119]);
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ providers: [8, 119] }));
});

it("animede ülke Japonya / Kore / Çin / Tayvan; platform süzgeci yok", async () => {
  await render(<DiscoverScreen />);
  await pickType("Anime");
  expect(screen.getByText(t("discover.country"))).toBeTruthy();
  expect(screen.getByText(t("discover.countries.TW"))).toBeTruthy();
  expect(screen.queryByText(t("discover.countries.TR"))).toBeNull();
  expect(screen.queryByText(t("discover.platform"))).toBeNull();
});

it("yalnızca sonucu olan ülkeler; seçili ülke sonuçsuz kalsa da görünür", async () => {
  mockDiscover.mockResolvedValue({
    results: [],
    genreOptions: [],
    hasMore: false,
    providerOptions: [{ id: 119, name: "Amazon Prime Video", logoUrl: null }],
    countryOptions: ["TR", "KR", "US"],
  });
  await render(<DiscoverScreen />);
  await act(async () => {});
  expect(screen.getByText(t("discover.countries.KR"))).toBeTruthy();
  expect(screen.queryByText(t("discover.countries.IN"))).toBeNull();

  await act(async () => fireEvent.press(screen.getByText(t("discover.countries.KR"))));
  mockDiscover.mockResolvedValue({
    results: [],
    genreOptions: [],
    hasMore: false,
    providerOptions: [{ id: 119, name: "Amazon Prime Video", logoUrl: null }],
    countryOptions: ["TR"],
  });
  await act(async () => fireEvent.press(screen.getByText("Prime Video")));
  expect(screen.getByText(t("discover.countries.KR"))).toBeTruthy();
  expect(screen.queryByText(t("discover.countries.US"))).toBeNull();
});

it("bilgi alınamazsa (null) bütün ülkeler", async () => {
  mockDiscover.mockResolvedValue({
    results: [],
    genreOptions: [],
    hasMore: false,
    providerOptions: [],
    countryOptions: null,
  });
  await render(<DiscoverScreen />);
  await act(async () => {});
  expect(screen.getByText(t("discover.countries.IN"))).toBeTruthy();
});

it("makalede sonucu olan diller; seçince gönderilir, türe geçince sıfırlanır", async () => {
  mockDiscover.mockResolvedValue({
    results: [],
    genreOptions: [],
    hasMore: false,
    providerOptions: [],
    languageOptions: ["tr", "en", "xx"],
  });
  await render(<DiscoverScreen />);
  await act(async () => {});
  expect(screen.queryByText(t("discover.language"))).toBeNull();

  await pickType("Makale");
  expect(screen.getByText(t("discover.language"))).toBeTruthy();
  expect(screen.getByText(t("discover.languages.en"))).toBeTruthy();
  expect(screen.getByText("XX")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText(t("discover.languages.tr"))));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ type: "article", language: "tr", page: 1 }));

  await pickType("Film");
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ type: "movie", language: null }));
});

it("Filtreleri temizle: seçili hepsi tek dokunuşta kalkar (kayıtlı platform dahil); seçim yoksa görünmez", async () => {
  await render(<DiscoverScreen />);
  await act(async () => {});
  // Kayıtlı platform (Netflix) seçili geliyor: 1 filtre.
  expect(screen.getByText(t("discover.clearFilters", { count: 1 }))).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText(t("discover.countries.KR"))));
  await act(async () => fireEvent.press(screen.getByText("9+ ★")));
  await act(async () => fireEvent.press(screen.getByText(t("discover.clearFilters", { count: 3 }))));
  expect(mockDiscover).toHaveBeenLastCalledWith(
    expect.objectContaining({ country: null, providers: [], minRating: 0, years: "all", genres: [], page: 1 }),
  );
  expect(mockSave).toHaveBeenCalledWith([]);
  expect(screen.queryByText(/^Filtreleri temizle|^Filtreyi temizle/)).toBeNull();
});

it("tür ve platformda Hepsi: seçimleri tek dokunuşta kaldırır, hiçbiri seçili değilken yanık", async () => {
  mockDiscover.mockResolvedValue({
    results: [],
    genreOptions: ["Dram", "Komedi"],
    hasMore: false,
    providerOptions: [{ id: 8, name: "Netflix", logoUrl: null }],
  });
  await render(<DiscoverScreen />);
  await act(async () => {});
  await act(async () => fireEvent.press(screen.getByText("Dram")));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ genres: ["Dram"], providers: [8] }));
  // Sırasıyla: tür, ülke, platform, yıl, puan satırlarının "Hepsi"si.
  const all = screen.getAllByText(t("searchFilters.everything"));
  expect(all.length).toBe(5);
  await act(async () => fireEvent.press(all[0]));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ genres: [] }));
  await act(async () => fireEvent.press(screen.getAllByText(t("searchFilters.everything"))[2]));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ providers: [] }));
  expect(mockSave).toHaveBeenLastCalledWith([]);
});

it("en son bakılan türle açılır; tür değişince kaydedilir", async () => {
  mockSavedType.mockResolvedValueOnce("anime");
  await render(<DiscoverScreen />);
  await act(async () => {});
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ type: "anime" }));
  await pickType("Dizi");
  expect(mockSaveType).toHaveBeenLastCalledWith("tv");
});

it("kitapta satır başlığı Baskı dili", async () => {
  mockDiscover.mockResolvedValue({
    results: [],
    genreOptions: [],
    hasMore: false,
    providerOptions: [],
    languageOptions: ["tr", "en", "de"],
  });
  await render(<DiscoverScreen />);
  await pickType("Kitap");
  expect(screen.getByText(t("discover.editionLanguage"))).toBeTruthy();
  expect(screen.getByText(t("discover.languages.de"))).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText(t("discover.languages.tr"))));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ type: "book", language: "tr" }));
});

it("tür seçici: tek düğme, pencerede bütün türler; seçili tür işaretli, filtre seçenekleri yana kaymaz", async () => {
  await render(<DiscoverScreen />);
  await act(async () => {});
  type Node = { props: Record<string, unknown>; parent: Node | null };
  const inHorizontal = (text: string) => {
    for (let n = screen.getByText(text) as unknown as Node | null; n; n = n.parent) if (n.props.horizontal) return true;
    return false;
  };
  expect(inHorizontal(t("discover.countries.KR"))).toBe(false);
  expect(inHorizontal("Netflix")).toBe(false);
  // Kapalıyken yalnızca seçili tür görünür.
  expect(screen.queryByText("Dizi")).toBeNull();
  await act(async () => fireEvent.press(screen.getByLabelText(/^Tür seç/)));
  expect(screen.getByText(t("discover.typeTitle"))).toBeTruthy();
  expect(screen.getByText("Dizi")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText("Dizi")));
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ type: "tv", page: 1 }));
  expect(mockSaveType).toHaveBeenLastCalledWith("tv");
});

it("en üstte Reels kartı: fragmanlara Keşfet'ten girilir", async () => {
  await render(<DiscoverScreen />);
  await act(async () => {});
  expect(screen.getByTestId("discover-reels")).toBeTruthy();
  expect(screen.getByText(t("discover.reels"))).toBeTruthy();
  expect(screen.getByText(t("discover.reelsSub"))).toBeTruthy();
  expect(mockHrefs).toContain("/reels");
});

it("toplu seçim: süzgeç değişse de seçilenler kalır, hepsine tek seferde durum verilir", async () => {
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const page = (...titles: string[]) => ({
    results: titles.map((x) => ({ id: x, title: x, type: "movie", genres: [] })),
    genreOptions: [],
    hasMore: false,
    providerOptions: [],
  });
  mockDiscover.mockReset().mockResolvedValueOnce(page("A", "B")).mockResolvedValue(page("C", "D"));
  mockSavedType.mockResolvedValue(null);
  await render(<DiscoverScreen />);
  await act(async () => fireEvent.press(await screen.findByText(t("search.pick.select"))));
  const first = screen.queryByText("A") ? "A" : "C";
  await act(async () => fireEvent.press(screen.getByText(first)));
  mockDiscover.mockResolvedValue(page("E", "F"));
  await act(async () => fireEvent.press(screen.getByText("8+ ★")));
  await act(async () => fireEvent.press(await screen.findByText("F")));
  expect(screen.getByText(t("bulkAdd.selectedCount", { count: 2 }))).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText(libraryStatusLabel("movie", "completed"))));
  expect(mockSaveEntries).toHaveBeenCalledWith("me", [first, "F"], { status: "completed" });
});
