import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import ProfileScreen from "@/app/(app)/(tabs)/profile";
import { t } from "@/lib/i18n";
import {
  getLibraryStats,
  getRecentActivity,
  getTypeCovers,
  type ActivityItem,
  type LibraryStatRow,
} from "@/lib/profile";

jest.mock("@/components/badges-section", () => ({ BadgesSection: () => null }));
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
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    useNavigation: () => ({ addListener: () => () => {}, isFocused: () => true }),
  };
});
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/lib/profile", () => ({
  getLibraryStats: jest.fn(),
  getRecentActivity: jest.fn(),
  getTypeCovers: jest.fn(),
}));
jest.mock("@/lib/social", () => ({ getFollowCounts: () => Promise.resolve({ followers: 12, following: 3 }) }));
jest.mock("@/lib/share", () => ({ shareLink: jest.fn() }));
const mockAuth = {
  session: { user: { id: "me" } },
  profile: { username: "can", display_name: "Can", avatar_url: null, is_supporter: false },
};
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/components/poster-image", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return { PosterImage: (p: { accessibilityLabel?: string }) => <Text>{`kapak ${p.accessibilityLabel}`}</Text> };
});
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/lists-shelf", () => ({ ListsShelf: () => null }));
jest.mock("@/components/supporter-badge", () => ({ SupporterBadge: () => null }));
jest.mock("@/components/user-creations", () => ({ UserCreations: () => null }));

const row = (p: Partial<LibraryStatRow>): LibraryStatRow => ({
  type: "movie",
  status: "completed",
  owned: false,
  items: 1,
  playtime_minutes: 0,
  ...p,
});
const act = (i: number): ActivityItem => ({
  kind: "library",
  at: new Date(Date.now() - i * 3_600_000).toISOString(),
  status: "completed",
  media: { id: `m${i}`, type: "movie", title: `Film ${i}`, posterUrl: null },
});

beforeEach(() => {
  jest.mocked(getLibraryStats).mockResolvedValue([]);
  jest.mocked(getRecentActivity).mockResolvedValue([]);
  jest.mocked(getTypeCovers).mockResolvedValue({});
});

it("özet: toplam, sahip olunan ve oynama saati", async () => {
  jest
    .mocked(getLibraryStats)
    .mockResolvedValue([
      row({ items: 10 }),
      row({ type: "game", owned: true, items: 4, playtime_minutes: 600 }),
      row({ type: "game", status: "in_progress", owned: true, items: 2, playtime_minutes: 300 }),
    ]);
  await render(<ProfileScreen />);
  await waitFor(() => expect(screen.getByText("16")).toBeTruthy());
  expect(screen.getByText("15")).toBeTruthy(); // 900 dk = 15 saat
  expect(screen.getByText(t("profile.gameDone"))).toBeTruthy();
  expect(screen.getByText(`2 ${t("profile.playing")}`)).toBeTruthy();
  // Hiç kaydı olmayan tür kartı gösterilmez.
  expect(screen.queryByText(t("profile.bookDone"))).toBeNull();
});

it("takipçi / takip sayıları", async () => {
  await render(<ProfileScreen />);
  await waitFor(() => expect(screen.getByText("12")).toBeTruthy());
  expect(screen.getByText("3")).toBeTruthy();
  expect(screen.getByText("@can")).toBeTruthy();
});

it("sayılara dokununca kendi listesi açılır", async () => {
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByText("12"));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/follows", params: { tab: "followers" } });
  await fireEvent.press(screen.getByText("3"));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/follows", params: { tab: "following" } });
});

it("son hareketler 2 ile başlar, 'tümü' ile açılır", async () => {
  jest.mocked(getRecentActivity).mockResolvedValue([1, 2, 3, 4].map(act));
  await render(<ProfileScreen />);
  await waitFor(() => expect(screen.getByText("Film 1")).toBeTruthy());
  expect(screen.queryByText("Film 3")).toBeNull();
  await fireEvent.press(screen.getByText(`${t("profile.all")} (4)`));
  expect(screen.getByText("Film 4")).toBeTruthy();
  await fireEvent.press(screen.getByText(t("profile.less")));
  expect(screen.queryByText("Film 4")).toBeNull();
});

it("istatistik yüklenemezse sıfır göstermez; tekrar denenince gelir", async () => {
  jest.mocked(getLibraryStats).mockRejectedValueOnce(new Error("ağ"));
  await render(<ProfileScreen />);
  await waitFor(() => expect(screen.getByText(t("common.loadFailed"))).toBeTruthy());
  expect(screen.queryByText(t("profile.entries"))).toBeNull();
  await fireEvent.press(screen.getByText(t("common.retry")));
  await waitFor(() => expect(screen.getByText(t("profile.entries"))).toBeTruthy());
});

it("üstte Arkadaşlarını bul girişi var", async () => {
  await render(<ProfileScreen />);
  await waitFor(() => expect(screen.getByLabelText(t("findFriends.open"))).toBeTruthy());
});

it("kartta neler olduğu görünür, dokununca o türün listesi açılır", async () => {
  jest
    .mocked(getLibraryStats)
    .mockResolvedValue([
      row({ items: 2 }),
      row({ status: "in_progress", items: 1 }),
      row({ type: "article", items: 1 }),
      row({ type: "tv", status: "in_progress", items: 1 }),
    ]);
  jest.mocked(getTypeCovers).mockResolvedValue({
    movie: [{ id: "a", title: "Dune", posterUrl: "p" }],
    article: [{ id: "b", title: "Bir makale", posterUrl: null }],
  });
  const open = (type: string, section: string) => ({
    pathname: "/user-library",
    params: { userId: "me", name: "", section, type },
  });
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByText("kapak Dune"));
  expect(router.push).toHaveBeenLastCalledWith(open("movie", "done"));
  // Kapağı olmayan türde başlık yazar.
  expect(screen.getByText("Bir makale")).toBeTruthy();
  await fireEvent.press(screen.getAllByText(`1 ${t("profile.watching")}`)[0]);
  expect(router.push).toHaveBeenLastCalledWith(open("movie", "now"));
  // Hiç bitirilen yoksa sürenler açılır.
  await fireEvent.press(screen.getByText(t("profile.tvDone")));
  expect(router.push).toHaveBeenLastCalledWith(open("tv", "now"));
});

it("kapaklar gelmezse sayılar yine görünür", async () => {
  jest.mocked(getLibraryStats).mockResolvedValue([row({ items: 7 })]);
  jest.mocked(getTypeCovers).mockRejectedValueOnce(new Error("ağ"));
  await render(<ProfileScreen />);
  expect(await screen.findByText(t("profile.movieDone"))).toBeTruthy();
  expect(screen.queryByText(t("common.loadFailed"))).toBeNull();
});
