import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import NewGroupScreen from "@/app/(app)/group-new";
import { createGroup, getMyGroups, type GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { router } from "expo-router";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  router: { replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/groups", () => ({ createGroup: jest.fn(), getMyGroups: jest.fn() }));
jest.mock("@/lib/social", () => ({
  listMutuals: () =>
    Promise.resolve([
      { id: "u1", username: "ayse", displayName: "Ayşe", avatarUrl: null },
      { id: "u2", username: "mert", displayName: "Mert", avatarUrl: null },
    ]),
}));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
// Arkadaş seçici: başlığı ve her arkadaş için bir düğme.
jest.mock("@/components/friend-picker", () => ({
  FriendPicker: ({
    friends,
    onToggle,
    header,
  }: {
    friends: { id: string; username: string }[];
    onToggle: (id: string) => void;
    header: ReactNode;
  }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable, Text, View } = require("react-native");
    return (
      <View>
        {header}
        {friends.map((f) => (
          <Pressable key={f.id} onPress={() => onToggle(f.id)}>
            <Text>{`seç:${f.username}`}</Text>
          </Pressable>
        ))}
      </View>
    );
  },
}));

const group = (p: Partial<GroupSummary>): GroupSummary => ({
  id: "g1",
  name: "Grup",
  role: "member",
  media: null,
  list: null,
  memberCount: 3,
  memberAvatars: [],
  lastMessage: null,
  unread: 0,
  updatedAt: "2026-12-01T00:00:00Z",
  ...p,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  jest.mocked(getMyGroups).mockResolvedValue([]);
});

it("arkadaş seçmeden de kurulur (sonra bağlantıyla davet edilir)", async () => {
  jest.mocked(createGroup).mockResolvedValue("g5");
  await render(<NewGroupScreen />);
  await waitFor(() => expect(screen.getByText("seç:ayse")).toBeTruthy());
  await fireEvent.changeText(screen.getByPlaceholderText(t("groupNew.namePlaceholder")), "Film gecesi");
  await fireEvent.press(screen.getByText(t("groupNew.createAndInvite")));
  expect(createGroup).toHaveBeenCalledWith(expect.objectContaining({ name: "Film gecesi", memberIds: [] }));
  expect(router.replace).toHaveBeenCalledWith({ pathname: "/group/[id]", params: { id: "g5" } });
});

it("ad boşsa kurulmaz", async () => {
  await render(<NewGroupScreen />);
  await waitFor(() => expect(screen.getByText("seç:ayse")).toBeTruthy());
  await fireEvent.press(screen.getByText("seç:ayse"));
  await fireEvent.press(screen.getByText(t("groupNew.createWith", { count: 1 })));
  expect(screen.getByText(t("groupNew.nameRequired"))).toBeTruthy();
  expect(createGroup).not.toHaveBeenCalled();
});

it("konu içerikten gelince ad önerilir; kurulunca gruba gider", async () => {
  mockParams = { mediaId: "m1", title: "Dune" };
  jest.mocked(createGroup).mockResolvedValue("g9");
  await render(<NewGroupScreen />);
  await waitFor(() => expect(screen.getByText("seç:mert")).toBeTruthy());
  expect(screen.getByDisplayValue(t("groupNew.defaultName", { title: "Dune" }))).toBeTruthy();
  await fireEvent.press(screen.getByText("seç:ayse"));
  await fireEvent.press(screen.getByText("seç:mert"));
  await fireEvent.press(screen.getByText(t("groupNew.createWith", { count: 2 })));
  expect(createGroup).toHaveBeenCalledWith({
    name: t("groupNew.defaultName", { title: "Dune" }),
    mediaId: "m1",
    listId: undefined,
    memberIds: ["u1", "u2"],
  });
  expect(router.replace).toHaveBeenCalledWith({ pathname: "/group/[id]", params: { id: "g9" } });
});

it("aynı konuda zaten grup varsa önce o gösterilir", async () => {
  mockParams = { mediaId: "m1", title: "Dune" };
  jest
    .mocked(getMyGroups)
    .mockResolvedValue([
      group({ id: "g1", name: "Dune kulübü", media: { id: "m1", type: "movie", title: "Dune", posterUrl: null } }),
      group({ id: "g2", name: "Başka grup" }),
    ]);
  await render(<NewGroupScreen />);
  await waitFor(() => expect(screen.getByText("Dune kulübü")).toBeTruthy());
  expect(screen.queryByText("Başka grup")).toBeNull();
});

it("kurulamazsa hata gösterir", async () => {
  jest.mocked(createGroup).mockRejectedValue(new Error("ağ"));
  await render(<NewGroupScreen />);
  await waitFor(() => expect(screen.getByText("seç:ayse")).toBeTruthy());
  await fireEvent.changeText(screen.getByPlaceholderText(t("groupNew.namePlaceholder")), "Grup");
  await fireEvent.press(screen.getByText("seç:ayse"));
  await fireEvent.press(screen.getByText(t("groupNew.createWith", { count: 1 })));
  await waitFor(() => expect(screen.getByText(t("groupNew.createFailed"))).toBeTruthy());
  expect(router.replace).not.toHaveBeenCalled();
});
