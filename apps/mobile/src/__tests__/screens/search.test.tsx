import type { SearchResult } from "@momenta/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import SearchScreen from "@/app/(app)/(tabs)/search";
import type { ActionItem } from "@/components/action-menu";
import { t } from "@/lib/i18n";
import { libraryStatusLabel, mediaTypeLabels } from "@/lib/labels";
import { saveLibraryEntries } from "@/lib/library";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/use-debounced", () => ({
  useDebounced: <T,>(v: T) => v,
  useSettled: <T,>(v: T) => [v, () => {}],
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
  useNavigation: () => ({ addListener: () => () => {}, isFocused: () => true }),
}));
// Uzun basma menüsü: açılan seçenekleri teste ver.
const mockMenuOpen = jest.fn();
jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: mockMenuOpen, menu: null }) }));
jest.mock("@/components/media-row", () => ({
  MediaRow: ({ item }: { item: SearchResult }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>{item.title}</Text>;
  },
}));
jest.mock("@/components/people-row", () => ({ PeopleRow: () => null }));
jest.mock("@/components/search/people-list", () => ({ PeopleList: () => null }));
jest.mock("@/components/search-suggestions", () => ({ SearchSuggestions: () => null }));
jest.mock("@/components/suggestions-list", () => ({ SuggestionsList: () => null }));
jest.mock("@/lib/content-types", () => ({ useHiddenTypes: () => new Set(["podcast"]) }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/lib/library", () => ({ saveLibraryEntries: jest.fn(() => Promise.resolve()) }));
jest.mock("@/components/add-to-list-button", () => ({ ListPickerSheet: () => null }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/components/search-filters", () => ({
  ...jest.requireActual("@/components/search-filters"),
  SearchFilterSheet: () => null,
}));

const result = (id: string, title: string, type = "movie") =>
  ({
    id,
    title,
    type,
    originalTitle: null,
    year: 2020,
    posterUrl: null,
    genres: [],
    voteAverage: null,
    voteCount: 0,
  }) as SearchResult;

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
});

const search = (q: string) => fireEvent.changeText(screen.getByPlaceholderText(t("search.placeholder")), q);

it("tek harfte arama yapılmaz", async () => {
  await render(<SearchScreen />);
  await search(" a ");
  expect(mockDb.count("fn:search")).toBe(0);
});

it("sonuçlar listelenir; kapatılan türler (Ayarlar) gösterilmez", async () => {
  mockDb.respond("fn:search", {
    data: { results: [result("1", "Dune"), result("2", "Dune Podcast", "podcast")], people: [] },
  });
  await render(<SearchScreen />);
  await search("  dune ");
  await waitFor(() => expect(screen.getByText("Dune")).toBeTruthy());
  expect(screen.queryByText("Dune Podcast")).toBeNull();
  expect(mockDb.call("fn:search").first("invoke")).toEqual({ body: { query: "dune", youtube: false } });
});

it("hata ve boş sonuç mesajları", async () => {
  mockDb.respond("fn:search", { error: { message: "500" } }, { data: { results: [] } });
  await render(<SearchScreen />);
  await search("dune");
  await waitFor(() => expect(screen.getByText(t("search.failed"))).toBeTruthy());
  await search("dunee");
  await waitFor(() => expect(screen.getByText(t("search.noResults"))).toBeTruthy());
});

it("YouTube'da tam arama yalnızca istenince yapılır", async () => {
  mockDb.respond(
    "fn:search",
    { data: { results: [result("1", "Dune")] } },
    { data: { results: [result("1", "Dune")] } },
  );
  await render(<SearchScreen />);
  await search("dune");
  await waitFor(() => expect(screen.getByText("Dune")).toBeTruthy());
  expect(mockDb.count("fn:search")).toBe(1);
  await fireEvent.press(screen.getByText(t("search.searchYoutube")));
  await waitFor(() => expect(mockDb.count("fn:search")).toBe(2));
  expect(mockDb.call("fn:search", 1).first("invoke")).toEqual({ body: { query: "dune", youtube: true } });
});

it("çoklu seçim: uzun basıp seç, ötekini ekle, hepsine tek seferde durum ver", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockDb.respond("fn:search", { data: { results: [result("1", "Dune"), result("2", "Arrival")] } });
  await render(<SearchScreen />);
  await search("film");
  await waitFor(() => expect(screen.getByText("Dune")).toBeTruthy());

  await fireEvent(screen.getByText("Dune"), "longPress");
  // Menüdeki "Seç" seçeneği (menünün kendisi taklit).
  const extra = mockMenuOpen.mock.calls[0][1] as ActionItem[];
  extra.find((i) => i.label === t("search.pick.select"))!.onPress();
  await waitFor(() => expect(screen.getByText(t("bulkAdd.selectedCount", { count: 1 }))).toBeTruthy());

  await fireEvent.press(screen.getByText("Arrival"));
  await waitFor(() => expect(screen.getByText(t("bulkAdd.selectedCount", { count: 2 }))).toBeTruthy());
  await fireEvent.press(screen.getByText(libraryStatusLabel("movie", "planned")));

  await waitFor(() => expect(saveLibraryEntries).toHaveBeenCalledWith("me", ["1", "2"], { status: "planned" }));
  await waitFor(() => expect(alert).toHaveBeenCalledWith(t("search.pick.saved", { count: 2 })));
  expect(screen.queryByText(t("search.pick.hint"))).toBeNull();
});

it("sonuç yoksa eksik içerik bildirilebilir; hepsi kapalı türdeyse nedeni yazar", async () => {
  mockDb.respond("fn:search", { data: { results: [] } });
  await render(<SearchScreen />);
  await search("olmayan kitap");
  expect(await screen.findByText(t("search.noResults"))).toBeTruthy();
  expect(screen.getByText(t("search.reportMissing"))).toBeTruthy();
  mockDb.respond("fn:search", { data: { results: [result("p1", "Bir podcast", "podcast")] } });
  await search("bir podcast");
  expect(await screen.findByText(t("search.onlyHidden", { types: "Podcast" }))).toBeTruthy();
});

it("çok tür olunca tür seçimi tek düğmede; pencereden seçilince liste süzülür", async () => {
  const types = ["game", "movie", "tv", "anime", "book", "manga"];
  mockDb.respond("fn:search", {
    data: { results: types.map((x, i) => result(String(i), `Dune ${x}`, x)), people: [] },
  });
  await render(<SearchScreen />);
  await search("dune");
  expect(await screen.findByText("Dune game")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: `${t("filterChoice.type")}: ${t("search.all")}` }));
  await fireEvent.press(screen.getAllByText(mediaTypeLabels().game)[0]);
  await waitFor(() => expect(screen.queryByText("Dune movie")).toBeNull());
  expect(screen.getByText("Dune game")).toBeTruthy();
});
