import type { FeedItem } from "@momenta/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import FeedScreen from "@/app/(app)/(tabs)/feed";
import type { FeedGroup } from "@/lib/feed-groups";
import { t } from "@/lib/i18n";
import { getFeed, getForYouFeed } from "@/lib/social";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    router: { push: jest.fn() },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/lib/social", () => ({
  ...jest.requireActual("@/lib/social"),
  getFeed: jest.fn(() => Promise.resolve([])),
  getForYouFeed: jest.fn(() => Promise.resolve([])),
  searchUsers: jest.fn(() => Promise.resolve([])),
}));
const mockPromos = [{ id: "p1" }];
jest.mock("@/lib/ads", () => ({
  ...jest.requireActual("@/lib/ads"),
  getFeedPromos: () => Promise.resolve(mockPromos),
}));
jest.mock("@/lib/suggestions", () => ({ getSuggestions: () => Promise.resolve([]) }));
jest.mock("@/lib/klipy", () => ({ klipyAvailable: false }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
const mockUnread = { count: 0, latestUnread: null, refresh: () => {} };
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => mockUnread }));
jest.mock("@/components/feed-card", () => ({
  FeedCard: ({ group }: { group: FeedGroup }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>{`kart:${group.key}`}</Text>;
  },
}));
jest.mock("@/components/promo-card", () => ({
  PromoCard: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>sponsorlu</Text>;
  },
}));
jest.mock("@/components/for-you-picks", () => ({ ForYouPicks: () => null }));
jest.mock("@/components/just-posted", () => ({ JustPosted: () => null }));
jest.mock("@/components/user-row", () => ({ UserRow: () => null }));
jest.mock("@/components/people-suggestions", () => ({
  PeopleSuggestions: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>kişi-önerileri</Text>;
  },
}));
jest.mock("@/components/pick-card", () => ({ isPickItem: () => false, PickCard: () => null }));

const item = (i: number, p: Partial<FeedItem> = {}): FeedItem => ({
  kind: "review",
  at: new Date(Date.now() - i * 60_000).toISOString(),
  user: { id: `u${i}`, username: `u${i}`, displayName: null, avatarUrl: null },
  media: { id: `m${i}`, type: "movie", title: `Film ${i}`, posterUrl: null },
  status: null,
  rating: null,
  body: "yorum",
  hasSpoiler: false,
  list: null,
  ...p,
});

beforeEach(() => jest.clearAllMocks());

it("Takip ettiklerin boşsa tanıyabileceğin kişileri gösterir", async () => {
  await render(<FeedScreen />);
  await fireEvent.press(screen.getByText(t("feed.following")));
  await waitFor(() => expect(screen.getByText(t("feed.emptyFollowing"))).toBeTruthy());
  expect(screen.getByText("kişi-önerileri")).toBeTruthy();
});

it("Sana özel boşsa zevk seçmeye yönlendirir", async () => {
  await render(<FeedScreen />);
  await waitFor(() => expect(screen.getByText(t("feed.emptyForYou"))).toBeTruthy());
  expect(screen.getByText(t("feed.pickTaste"))).toBeTruthy();
});

it("sponsorlu kart akışa serpiştirilir", async () => {
  jest.mocked(getForYouFeed).mockResolvedValue([1, 2, 3, 4].map((i) => item(i)));
  await render(<FeedScreen />);
  await waitFor(() => expect(screen.getByText("sponsorlu")).toBeTruthy());
});

it("YouTube kesitinden meme varsa sponsorlu kart gösterilmez (YouTube kuralı III.G.1.d)", async () => {
  jest
    .mocked(getForYouFeed)
    .mockResolvedValue([
      ...[1, 2, 3].map((i) => item(i)),
      item(4, { kind: "meme", meme: { id: "x", imageUrl: "https://i.ytimg.com/vi/a/0.jpg" } as FeedItem["meme"] }),
    ]);
  await render(<FeedScreen />);
  await waitFor(() => expect(screen.getByText(/kart:meme-x/)).toBeTruthy());
  expect(screen.queryByText("sponsorlu")).toBeNull();
});

it("filtre: yalnızca puanlılar", async () => {
  jest.mocked(getForYouFeed).mockResolvedValue([item(1, { rating: 8 }), item(2)]);
  await render(<FeedScreen />);
  await waitFor(() => expect(screen.getAllByText(/^kart:/)).toHaveLength(2));
  await fireEvent.press(screen.getByText(t("feed.ratings")));
  await waitFor(() => expect(screen.getAllByText(/^kart:/)).toHaveLength(1));
  expect(screen.queryByText("sponsorlu")).toBeNull();
});

it("Takip edilenler sekmesi kendi akışını gösterir", async () => {
  jest.mocked(getFeed).mockResolvedValue([item(5)]);
  await render(<FeedScreen />);
  await fireEvent.press(screen.getByText(t("feed.following")));
  await waitFor(() => expect(screen.getByText(/kart:r-u5-m5/)).toBeTruthy());
});
