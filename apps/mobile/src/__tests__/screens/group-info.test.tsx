import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import GroupInfoScreen from "@/app/(app)/group-info";
import {
  disbandGroup,
  getMembers,
  getMyGroups,
  removeMember,
  setGroupAdmin,
  type GroupMember,
  type GroupRole,
} from "@/lib/groups";
import { t } from "@/lib/i18n";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  router: { dismissTo: jest.fn() },
  useLocalSearchParams: () => ({ id: "g1" }),
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/social", () => ({ listMutuals: jest.fn(() => Promise.resolve([])) }));
jest.mock("@/lib/groups", () => ({
  ...jest.requireActual("@/lib/groups"),
  disbandGroup: jest.fn(() => Promise.resolve()),
  getMembers: jest.fn(),
  getMyGroups: jest.fn(),
  removeMember: jest.fn(() => Promise.resolve()),
  setGroupAdmin: jest.fn(() => Promise.resolve()),
}));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/friend-picker", () => ({ FriendPicker: () => null }));

const person = (id: string, displayName: string, role: GroupRole): GroupMember => ({
  id,
  username: id,
  displayName,
  avatarUrl: null,
  role,
});
const manage = (name: string) => t("groupInfo.manage", { name });

async function open(role: GroupRole) {
  jest.mocked(getMyGroups).mockResolvedValue([{ id: "g1", name: "Film", role }] as never);
  jest
    .mocked(getMembers)
    .mockResolvedValue([
      person("me", "Ben", role),
      person("o", "Kurucu Kişi", role === "owner" ? "admin" : "owner"),
      person("a", "Ayşe", "admin"),
      person("u", "Umut", "member"),
    ]);
  await render(<GroupInfoScreen />);
  await screen.findByText("Umut");
}

beforeEach(() => jest.clearAllMocks());

it("kurucu yönetici atar ve yöneticiliği alır", async () => {
  await open("owner");
  await fireEvent.press(screen.getByLabelText(manage("Umut")));
  await fireEvent.press(screen.getByText(t("groupInfo.makeAdmin")));
  expect(setGroupAdmin).toHaveBeenCalledWith("g1", "u", true);
  await waitFor(() => expect(getMembers).toHaveBeenCalledTimes(2));

  await fireEvent.press(screen.getByLabelText(manage("Ayşe")));
  await fireEvent.press(screen.getByText(t("groupInfo.removeAdmin")));
  expect(setGroupAdmin).toHaveBeenLastCalledWith("g1", "a", false);
});

it("yönetici yalnızca üyeleri çıkarır; atayamaz, dağıtamaz", async () => {
  await open("admin");
  expect(screen.queryByLabelText(manage("Ayşe"))).toBeNull();
  expect(screen.queryByLabelText(manage("Kurucu Kişi"))).toBeNull();
  expect(screen.queryByText(t("groupInfo.disband"))).toBeNull();
  await fireEvent.press(screen.getByLabelText(manage("Umut")));
  expect(screen.queryByText(t("groupInfo.makeAdmin"))).toBeNull();
  await fireEvent.press(screen.getByText(t("groupInfo.kick")));
  expect(screen.getByText(t("groupInfo.kickWarning", { name: "Umut" }))).toBeTruthy();
  expect(removeMember).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("groupInfo.confirmKick")));
  expect(removeMember).toHaveBeenCalledWith("g1", "u");
  await waitFor(() => expect(screen.queryByText("Umut")).toBeNull());
});

it("üye kimseyi yönetemez", async () => {
  await open("member");
  expect(screen.queryByLabelText(manage("Umut"))).toBeNull();
  expect(screen.queryByText(t("groupInfo.disband"))).toBeNull();
});

it("kurucu onaylayınca grubu dağıtır; olmazsa söyler", async () => {
  await open("owner");
  jest.mocked(disbandGroup).mockRejectedValueOnce(new Error("ağ"));
  await fireEvent.press(screen.getByText(t("groupInfo.disband")));
  expect(disbandGroup).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("groupInfo.confirmDisband")));
  expect(await screen.findByText(t("groupInfo.disbandFailed"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("common.cancel")));
  await fireEvent.press(screen.getByText(t("groupInfo.disband")));
  await fireEvent.press(screen.getByText(t("groupInfo.confirmDisband")));
  await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith({ pathname: "/inbox", params: { tab: "groups" } }));
});
