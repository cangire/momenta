import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import FollowsScreen from "@/app/(app)/follows";
import { t } from "@/lib/i18n";
import { listFollowers, listFollowing, removeFollower, unfollow } from "@/lib/social";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
let mockTab: string | undefined;
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    useLocalSearchParams: () => ({ tab: mockTab }),
  };
});
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/message-reactions", () => ({ ReactionPicker: () => null, WhoReacted: () => null }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/lib/social", () => ({
  listFollowers: jest.fn(),
  listFollowing: jest.fn(),
  removeFollower: jest.fn(() => Promise.resolve()),
  unfollow: jest.fn(() => Promise.resolve()),
}));

const user = (id: string, displayName: string) => ({ id, username: id, displayName, avatarUrl: null });

beforeEach(() => {
  mockTab = undefined;
  jest.clearAllMocks();
  jest.mocked(listFollowers).mockResolvedValue([user("isil", "Işıl"), user("mert", "Mert")]);
  jest.mocked(listFollowing).mockResolvedValue([user("burak", "Burak")]);
});

it("takipçi onaydan sonra çıkarılır", async () => {
  await render(<FollowsScreen />);
  expect(await screen.findByText(`${t("follows.followers")} 2`)).toBeTruthy();
  await fireEvent.press(screen.getAllByText(t("follows.remove"))[1]);
  expect(await screen.findByText(t("follows.removeWarning", { name: "Mert" }))).toBeTruthy();
  expect(removeFollower).not.toHaveBeenCalled();
  const buttons = screen.getAllByText(t("follows.removeLabel"));
  await fireEvent.press(buttons[buttons.length - 1]);
  await waitFor(() => expect(removeFollower).toHaveBeenCalledWith("mert"));
  await waitFor(() => expect(screen.queryByText("Mert")).toBeNull());
  expect(screen.getByText("Işıl")).toBeTruthy();
});

it("takip ettiklerin sekmesi: takip bırakılamazsa kişi listede kalır ve söylenir", async () => {
  mockTab = "following";
  jest.mocked(unfollow).mockRejectedValueOnce(new Error("ağ"));
  await render(<FollowsScreen />);
  await fireEvent.press(await screen.findByText(t("follows.unfollow")));
  await screen.findByText(t("follows.unfollowWarning", { name: "Burak" }));
  const buttons = screen.getAllByText(t("follows.unfollowLabel"));
  await fireEvent.press(buttons[buttons.length - 1]);
  await waitFor(() => expect(unfollow).toHaveBeenCalledWith("me", "burak"));
  expect(await screen.findByText(t("userScreen.actionFailed"))).toBeTruthy();
  expect(screen.getByText("Burak")).toBeTruthy();
});

it("arama aksansız da bulur", async () => {
  await render(<FollowsScreen />);
  await screen.findByText("Işıl");
  await fireEvent.changeText(screen.getByPlaceholderText(t("chatPicker.search")), "isıl");
  expect(screen.getByText("Işıl")).toBeTruthy();
  expect(screen.queryByText("Mert")).toBeNull();
});

it("yüklenemezse tekrar denenir", async () => {
  jest.mocked(listFollowers).mockRejectedValueOnce(new Error("ağ"));
  await render(<FollowsScreen />);
  await fireEvent.press(await screen.findByText(t("common.retry")));
  expect(await screen.findByText("Işıl")).toBeTruthy();
});
