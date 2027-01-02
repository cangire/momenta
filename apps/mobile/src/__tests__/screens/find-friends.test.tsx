import { act, fireEvent, render, screen } from "@testing-library/react-native";

import FindFriendsScreen from "@/app/(app)/find-friends";
import { t } from "@/lib/i18n";

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
let mockFirst: string | undefined;
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ first: mockFirst }),
  get router() {
    return mockRouter;
  },
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(cb, [cb]);
  },
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: { user: { id: "u1" } }, profile: { username: "cantest" } }),
}));
jest.mock("@/lib/use-debounced", () => ({ useDebounced: (v: string) => v }));
const mockShare = jest.fn();
jest.mock("@/lib/invite", () => ({ shareInvite: (u: string) => mockShare(u) }));
const mockSearch = jest.fn();
jest.mock("@/lib/social", () => ({
  searchUsers: (q: string) => mockSearch(q),
  getBlockedIds: () => Promise.resolve(new Set()),
  follow: jest.fn(),
  unfollow: jest.fn(),
}));
jest.mock("@/components/people-suggestions", () => ({
  PeopleSuggestions: ({ onCount }: { onCount?: (n: number) => void }) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").createElement(require("react-native").Text, { onPress: () => onCount?.(2) }, "ÖNERİLER"),
}));
jest.mock("@/components/user-row", () => ({
  UserRow: ({ user }: { user: { username: string } }) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").createElement(require("react-native").Text, null, `@${user.username}`),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFirst = undefined;
});

it("davet, arama ve önerilen kişiler tek ekranda; davet kendi bağlantını paylaşır", async () => {
  await render(<FindFriendsScreen />);
  expect(screen.getByText("ÖNERİLER")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText(t("findFriends.invite"))));
  expect(mockShare).toHaveBeenCalledWith("cantest");
});

it("kullanıcı adıyla arar, sonuçları ya da bulunamadı'yı gösterir", async () => {
  mockSearch.mockResolvedValueOnce([{ id: "x", username: "ayse", displayName: "Ayşe", followState: "none" }]);
  await render(<FindFriendsScreen />);
  await act(async () => fireEvent.changeText(screen.getByPlaceholderText(t("feed.searchPlaceholder")), "ay"));
  expect(await screen.findByText("@ayse")).toBeTruthy();
  expect(mockSearch).toHaveBeenCalledWith("ay");

  mockSearch.mockResolvedValueOnce([]);
  await act(async () => fireEvent.changeText(screen.getByPlaceholderText(t("feed.searchPlaceholder")), "zzz"));
  expect(await screen.findByText(t("findFriends.noResults"))).toBeTruthy();
});

it("tek harfle aramaz", async () => {
  await render(<FindFriendsScreen />);
  await act(async () => fireEvent.changeText(screen.getByPlaceholderText(t("feed.searchPlaceholder")), "a"));
  expect(mockSearch).not.toHaveBeenCalled();
});

it("Tamam geldiği yere döner, geri gidilecek yer yoksa ana sayfaya", async () => {
  await render(<FindFriendsScreen />);
  await act(async () => fireEvent.press(screen.getByText(t("findFriends.done"))));
  expect(mockRouter.back).toHaveBeenCalled();
  mockRouter.canGoBack.mockReturnValueOnce(false);
  await act(async () => fireEvent.press(screen.getByText(t("findFriends.done"))));
  expect(mockRouter.replace).toHaveBeenCalledWith("/");
});

it("ilk girişte takip ettikçe sayaç ilerler, takip etmeden de geçilebilir", async () => {
  mockFirst = "1";
  await render(<FindFriendsScreen />);
  expect(screen.getByText(t("taste.skip"))).toBeTruthy();
  await fireEvent.press(screen.getByText("ÖNERİLER"));
  await fireEvent.press(screen.getByText(t("findFriends.progress", { count: 2, goal: 3 })));
  expect(mockRouter.back).toHaveBeenCalled();
});
