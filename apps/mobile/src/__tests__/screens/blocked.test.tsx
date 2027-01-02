import { act, fireEvent, render, screen } from "@testing-library/react-native";

import BlockedScreen from "@/app/(app)/blocked";
import MutedScreen from "@/app/(app)/muted";
import { markBlocked, markUnblocked } from "@/lib/blocked-store";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({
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
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/blocked-store", () => ({ markBlocked: jest.fn(), markUnblocked: jest.fn() }));
const mockSocial = {
  listBlocked: jest.fn(),
  unblockUser: jest.fn(),
  listMuted: jest.fn(),
  unmuteUser: jest.fn(),
};
jest.mock("@/lib/social", () => ({
  listBlocked: (me: string) => mockSocial.listBlocked(me),
  unblockUser: (me: string, id: string) => mockSocial.unblockUser(me, id),
  listMuted: (me: string) => mockSocial.listMuted(me),
  unmuteUser: (me: string, id: string) => mockSocial.unmuteUser(me, id),
}));
const user = { id: "x", username: "mert", displayName: "Mert", avatarUrl: null };
const press = (label: string) => act(async () => fireEvent.press(screen.getByText(label)));

beforeEach(() => jest.clearAllMocks());

it("engeli kaldırınca satır gider, akıştaki gizleme de kalkar", async () => {
  mockSocial.listBlocked.mockResolvedValue([user]);
  mockSocial.unblockUser.mockResolvedValue(undefined);
  await render(<BlockedScreen />);
  expect(await screen.findByText("@mert")).toBeTruthy();
  await press(t("userScreen.unblock"));
  expect(mockSocial.unblockUser).toHaveBeenCalledWith("me", "x");
  expect(markUnblocked).toHaveBeenCalledWith("x");
  expect(markBlocked).not.toHaveBeenCalled();
  expect(await screen.findByText(t("blocked.empty"))).toBeTruthy();
});

it("kaldırılamazsa satır geri gelir ve gizleme sürer", async () => {
  mockSocial.listBlocked.mockResolvedValue([user]);
  mockSocial.unblockUser.mockRejectedValue(new Error("ağ"));
  await render(<BlockedScreen />);
  await screen.findByText("@mert");
  await press(t("userScreen.unblock"));
  expect(screen.getByText("@mert")).toBeTruthy();
  expect(markUnblocked).not.toHaveBeenCalled();
});

it("liste alınamazsa boş görünmez, Tekrar dene yeniden alır", async () => {
  mockSocial.listBlocked.mockRejectedValueOnce(new Error("ağ")).mockResolvedValueOnce([user]);
  await render(<BlockedScreen />);
  await screen.findByText(t("common.retry"));
  await press(t("common.retry"));
  expect(await screen.findByText("@mert")).toBeTruthy();
});

it("sessize aldıklarım aynı listeyi kullanır", async () => {
  mockSocial.listMuted.mockResolvedValue([user]);
  mockSocial.unmuteUser.mockResolvedValue(undefined);
  await render(<MutedScreen />);
  await screen.findByText("@mert");
  await press(t("userScreen.unmute"));
  expect(mockSocial.unmuteUser).toHaveBeenCalledWith("me", "x");
});
