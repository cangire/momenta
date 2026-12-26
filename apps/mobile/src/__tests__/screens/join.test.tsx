import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import JoinGroupScreen from "@/app/join/[code]";
import { t } from "@/lib/i18n";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ code: "k1" }),
}));
const mockGet = jest.fn();
const mockJoin = jest.fn();
const mockRemember = jest.fn((_code: string) => Promise.resolve());
jest.mock("@/lib/group-invite", () => ({
  getGroupInvite: (c: string) => mockGet(c),
  joinGroup: (c: string) => mockJoin(c),
  rememberGroupInvite: (c: string) => mockRemember(c),
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
let mockAuth: { session: unknown; profile: unknown };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { session: { user: { id: "me" } }, profile: { age_band: "13+" } };
  mockGet.mockResolvedValue({ name: "Cuma gecesi", count: 4 });
});

it("oturum açıkken tek dokunuşla katılır ve gruba gider", async () => {
  mockJoin.mockResolvedValue({ id: "g1" });
  await render(<JoinGroupScreen />);
  expect(await screen.findByText(t("groupInvite.invited", { name: "Cuma gecesi" }))).toBeTruthy();
  expect(mockJoin).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("groupInvite.join")));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/group/[id]", params: { id: "g1" } }));
  expect(mockRemember).not.toHaveBeenCalled();
});

it("oturum yoksa davet saklanır, girişe gider", async () => {
  mockAuth = { session: null, profile: null };
  await render(<JoinGroupScreen />);
  await fireEvent.press(await screen.findByText(t("groupInvite.signIn")));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/sign-in"));
  expect(mockRemember).toHaveBeenCalledWith("k1");
});

it("yaş sorusu bekleyen hesapta davet kaybolmaz", async () => {
  mockAuth = { session: { user: { id: "me" } }, profile: { age_band: null } };
  await render(<JoinGroupScreen />);
  await waitFor(() => expect(mockRemember).toHaveBeenCalledWith("k1"));
});

it("grup doluysa nedeni söyler", async () => {
  mockJoin.mockResolvedValue({ error: "full" });
  await render(<JoinGroupScreen />);
  await fireEvent.press(await screen.findByText(t("groupInvite.join")));
  expect(await screen.findByText(t("groupInvite.full"))).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});

it("geçersiz bağlantıda katılma düğmesi yok; yüklenemezse tekrar denenir", async () => {
  mockGet.mockResolvedValueOnce(null);
  const first = await render(<JoinGroupScreen />);
  expect(await screen.findByText(t("groupInvite.invalid"))).toBeTruthy();
  expect(screen.queryByText(t("groupInvite.join"))).toBeNull();
  await first.unmount();

  mockGet.mockRejectedValueOnce(new Error("ağ"));
  await render(<JoinGroupScreen />);
  await fireEvent.press(await screen.findByText(t("common.retry")));
  expect(await screen.findByText(t("groupInvite.join"))).toBeTruthy();
});
