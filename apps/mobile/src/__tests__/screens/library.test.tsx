import type { LibraryItem } from "@momenta/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";

import LibraryScreen from "@/app/(app)/(tabs)/library";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { syncLibrary } from "@/lib/library-sync";

jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    useNavigation: () => ({ addListener: () => () => {}, isFocused: () => true }),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/lib/library-sync", () => ({ syncLibrary: jest.fn() }));
jest.mock("@/lib/library-sort", () => ({
  ...jest.requireActual("@/lib/library-sort"),
  getLibrarySort: () => Promise.resolve("updated"),
}));
jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: jest.fn(), menu: null }) }));
jest.mock("@/components/steam-card", () => ({ SteamCard: () => null }));
jest.mock("@/components/xbox-card", () => ({ XboxCard: () => null }));
jest.mock("@/components/empty-library", () => ({ EmptyLibrary: () => null }));
jest.mock("@/components/quick-review-sheet", () => ({ QuickReviewSheet: () => null }));
jest.mock("@/components/library-poster", () => ({
  LibraryPoster: ({ item }: { item: LibraryItem }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>{`kapak:${item.media.title}`}</Text>;
  },
}));

const item = (n: number, type: string, status: string) =>
  ({
    media: { id: `${type}${n}`, type, title: `${type} ${n}`, originalTitle: null, posterUrl: null },
    status,
    rating: null,
    owned: false,
    updatedAt: `2026-12-${10 + (n % 20)}T00:00:00Z`,
    createdAt: "2026-12-01T00:00:00Z",
  }) as unknown as LibraryItem;

beforeEach(() =>
  jest
    .mocked(syncLibrary)
    .mockResolvedValue([
      ...Array.from({ length: 17 }, (_, i) => item(i + 1, "movie", "completed")),
      item(1, "book", "completed"),
      item(2, "book", "in_progress"),
    ]),
);

it("bölüm rafında ilk kapaklar, Tümü'nde hepsi görünür", async () => {
  await render(<LibraryScreen />);
  await screen.findAllByText(/^kapak:/);
  await fireEvent.press(screen.getByText(t("library.allArrow")));
  expect(screen.getAllByText(/^kapak:/)).toHaveLength(18);
});

it("tür penceresinden kitap seçilince yalnızca kitaplar kalır", async () => {
  await render(<LibraryScreen />);
  await screen.findAllByText(/^kapak:/);
  await fireEvent.press(screen.getByText(t("filterChoice.type")));
  await fireEvent.press(screen.getByText(mediaTypeLabels().book));
  expect(screen.getAllByText(/^kapak:/).map((n) => n.props.children)).toEqual(["kapak:book 2", "kapak:book 1"]);
});

it("istek listesi oynayacağım, izleyeceğim diye ayrı raflarda durur", async () => {
  jest.mocked(syncLibrary).mockResolvedValue([item(1, "game", "planned"), item(1, "movie", "planned")]);
  await render(<LibraryScreen />);
  await screen.findAllByText(/^kapak:/);
  expect(screen.getByText(new RegExp(`^${t("library.short.want_play")}`))).toBeTruthy();
  expect(screen.getByText(new RegExp(`^${t("library.short.want_watch")}`))).toBeTruthy();
});
