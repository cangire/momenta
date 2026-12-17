import { act, fireEvent, render, screen } from "@testing-library/react-native";

import DiscoverScreen from "@/app/(app)/discover";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: jest.fn(), menu: null }) }));
jest.mock("@/components/media-row", () => ({ MediaRow: () => null }));
jest.mock("@/lib/content-types", () => ({
  useHiddenTypes: () => new Set(),
  visibleTypes: () => ["movie", "tv", "anime"],
}));
const mockDiscover = jest.fn();
const mockSave = jest.fn();
jest.mock("@/lib/discover", () => ({
  ...jest.requireActual("@/lib/discover"),
  discover: (q: unknown) => mockDiscover(q),
  loadSavedProviders: () => Promise.resolve([8]),
  saveProviders: (ids: number[]) => mockSave(ids),
}));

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

  await act(async () => fireEvent.press(screen.getByText("Amazon Prime Video")));
  expect(mockSave).toHaveBeenCalledWith([8, 119]);
  expect(mockDiscover).toHaveBeenLastCalledWith(expect.objectContaining({ providers: [8, 119] }));
});

it("animede ülke Japonya / Kore / Çin / Tayvan; platform süzgeci yok", async () => {
  await render(<DiscoverScreen />);
  await act(async () => fireEvent.press(screen.getAllByText(/Anime/)[0]));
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
  await act(async () => fireEvent.press(screen.getByText("Amazon Prime Video")));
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
