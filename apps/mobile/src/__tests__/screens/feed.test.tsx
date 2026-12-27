import type { FeedItem } from "@momenta/shared";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import FeedScreen from "@/app/(app)/(tabs)/feed";
import { saveCachedFeed } from "@/lib/feed-cache";
import type { FeedGroup } from "@/lib/feed-groups";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { getFeed, getForYouFeed, myFollowingCount } from "@/lib/social";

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
    useNavigation: () => ({ addListener: () => () => {}, isFocused: () => true }),
  };
});
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/lib/social", () => ({
  ...jest.requireActual("@/lib/social"),
  getFeed: jest.fn(() => Promise.resolve([])),
  getForYouFeed: jest.fn(() => Promise.resolve([])),
  searchUsers: jest.fn(() => Promise.resolve([])),
  myFollowingCount: jest.fn(() => Promise.resolve(50)),
}));
const mockCached: { forYou?: FeedItem[]; following?: FeedItem[] } = {};
jest.mock("@/lib/feed-cache", () => ({
  loadCachedFeed: jest.fn(() => Promise.resolve(mockCached)),
  saveCachedFeed: jest.fn(() => Promise.resolve()),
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
jest.mock("@/components/just-posted", () => ({ JustPosted: () => null }));
jest.mock("@/components/user-row", () => ({ UserRow: () => null }));
jest.mock("@/components/people-suggestions", () => ({
  PeopleStrip: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>kişi-şeridi</Text>;
  },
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

beforeEach(() => {
  jest.clearAllMocks();
  delete mockCached.forYou;
});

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

describe("Tanıyabileceğin kişiler şeridi", () => {
  it("az kişiyi takip edene Sana özel akışında gösterilir", async () => {
    jest.mocked(myFollowingCount).mockResolvedValue(3);
    jest.mocked(getForYouFeed).mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map((i) => item(i)));
    await render(<FeedScreen />);
    await waitFor(() => expect(screen.getByText("kişi-şeridi")).toBeTruthy());
  });

  it("Takip ettiklerin akışında da gösterilir", async () => {
    jest.mocked(myFollowingCount).mockResolvedValue(0);
    jest.mocked(getFeed).mockResolvedValue([1, 2].map((i) => item(i)));
    await render(<FeedScreen />);
    await fireEvent.press(screen.getByText(t("feed.following")));
    await waitFor(() => expect(screen.getByText("kişi-şeridi")).toBeTruthy());
  });

  it("çok kişiyi takip edene gösterilmez", async () => {
    jest.mocked(myFollowingCount).mockResolvedValue(10);
    jest.mocked(getForYouFeed).mockResolvedValue([1, 2, 3, 4, 5, 6].map((i) => item(i)));
    await render(<FeedScreen />);
    await waitFor(() => expect(screen.getAllByText(/^kart:/).length).toBeGreaterThan(0));
    expect(screen.queryByText("kişi-şeridi")).toBeNull();
  });

  it("filtre seçiliyken gösterilmez", async () => {
    jest.mocked(myFollowingCount).mockResolvedValue(1);
    jest.mocked(getForYouFeed).mockResolvedValue([1, 2, 3].map((i) => item(i, { rating: 8 })));
    await render(<FeedScreen />);
    await waitFor(() => expect(screen.getByText("kişi-şeridi")).toBeTruthy());
    await fireEvent.press(screen.getByText(t("feed.ratings")));
    await waitFor(() => expect(screen.queryByText("kişi-şeridi")).toBeNull());
  });
});

describe("açılış", () => {
  it("cihazdaki son akış hemen görünür, güncel hali gelince yerini alır", async () => {
    mockCached.forYou = [item(8)];
    let answer: (v: FeedItem[]) => void = () => {};
    jest.mocked(getForYouFeed).mockReturnValue(new Promise((r) => (answer = r)));
    await render(<FeedScreen />);
    await waitFor(() => expect(screen.getByText(/kart:r-u8-m8/)).toBeTruthy());
    // Açık sekmenin isteği bitmeden diğeri istenmez.
    expect(getFeed).not.toHaveBeenCalled();
    await act(async () => answer([item(9)]));
    await waitFor(() => expect(screen.getByText(/kart:r-u9-m9/)).toBeTruthy());
    expect(screen.queryByText(/kart:r-u8-m8/)).toBeNull();
    await waitFor(() => expect(getFeed).toHaveBeenCalledTimes(1));
    expect(saveCachedFeed).toHaveBeenCalledWith("me", { forYou: [item(9)].map(() => expect.anything()) });
  });

  it("ağ yoksa eldeki akış kalır", async () => {
    mockCached.forYou = [item(8)];
    jest.mocked(getForYouFeed).mockRejectedValue(new Error("ağ"));
    await render(<FeedScreen />);
    await waitFor(() => expect(getFeed).toHaveBeenCalled());
    expect(screen.getByText(/kart:r-u8-m8/)).toBeTruthy();
  });
});

describe("daha fazla yükle", () => {
  const page = (from: number) => Array.from({ length: 30 }, (_, i) => item(from + i));
  // İstek sürerken de dönsün diye sonucu beklenmez.
  const end = () => act(async () => void screen.getByTestId("feed-for-you").props.onEndReached());
  const openPage = async () => {
    jest.mocked(getForYouFeed).mockReset().mockResolvedValue([]).mockResolvedValueOnce(page(1));
    await render(<FeedScreen />);
    await act(async () => {});
  };

  it("sürerken ikinci kez istenmez; tekrar gelen gönderi bir kez görünür", async () => {
    await openPage();
    let answer!: (v: FeedItem[]) => void;
    jest.mocked(getForYouFeed).mockReturnValueOnce(new Promise((r) => (answer = r)));
    await end();
    await end();
    expect(getForYouFeed).toHaveBeenCalledTimes(2);
    // Sıralama kaydığı için ilk sayfanın son gönderisi yeniden gelir.
    await act(async () => answer(page(30)));
    const shown = screen.getByTestId("feed-for-you").props.data as { key: string }[];
    expect(new Set(shown.map((x) => x.key)).size).toBe(shown.length);
  });

  it("bağlantı koparsa eldekiler kalır, sonra yeniden denenir", async () => {
    await openPage();
    jest.mocked(getForYouFeed).mockRejectedValueOnce(new Error("ağ")).mockResolvedValueOnce([]);
    await end();
    await act(async () => {});
    expect(logError).toHaveBeenCalledWith(expect.any(Error), "feed.loadMore");
    await end();
    expect(getForYouFeed).toHaveBeenCalledTimes(3);
  });

  it("yenilerken bağlantı yoksa dönen simge durur", async () => {
    await openPage();
    const control = () => screen.getByTestId("feed-for-you").props.refreshControl.props;
    jest.mocked(getFeed).mockRejectedValueOnce(new Error("ağ"));
    await act(async () => control().onRefresh());
    expect(control().refreshing).toBe(false);
    expect(logError).toHaveBeenCalledWith(expect.any(Error), "feed.refresh");
  });
});
