import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import type { ReactNode } from "react";

import GroupChatScreen from "@/app/(app)/group/[id]";
import {
  getGroupMessages,
  getMyGroups,
  removeGroupMessage,
  removeMember,
  sendGroupMessage,
  subscribeGroup,
  type GroupMessage,
  type GroupSummary,
} from "@/lib/groups";
import { t } from "@/lib/i18n";
import { router } from "expo-router";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
const mockNavigation = { setOptions: jest.fn() };
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    router: { dismissTo: jest.fn(), push: jest.fn() },
    useLocalSearchParams: () => ({ id: "g1" }),
    useNavigation: () => mockNavigation,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/message-reactions", () => ({
  ...jest.requireActual("@/lib/message-reactions"),
  getReactions: jest.fn(() => Promise.resolve([])),
  reactToMessage: jest.fn(() => Promise.resolve("yeni")),
  subscribeReactions: jest.fn(() => () => {}),
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/lib/klipy", () => ({ klipyCustomerId: jest.fn(), klipyShared: jest.fn() }));
jest.mock("@/lib/groups", () => ({
  ...jest.requireActual("@/lib/groups"),
  removeGroupMessage: jest.fn(() => Promise.resolve()),
  getGroupMessages: jest.fn(),
  getMembers: () => Promise.resolve([{ id: "me", username: "can", displayName: null, avatarUrl: null, role: "owner" }]),
  getMyGroups: jest.fn(),
  getGroupSeen: () => Promise.resolve(new Map()),
  markGroupRead: () => Promise.resolve(),
  removeMember: jest.fn(),
  sendGroupMessage: jest.fn(),
  subscribeGroup: jest.fn(() => () => {}),
}));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
const mockUnread = { refresh: () => {} };
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => mockUnread }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/group-events", () => ({ GroupEvents: () => null }));
jest.mock("@/components/group-invite", () => ({
  GroupInvite: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>davet kartı</Text>;
  },
}));
jest.mock("@/components/meme-picker", () => ({ MemePicker: () => null }));
jest.mock("@/components/group-chat/message-row", () => ({
  GroupMessageRow: ({
    item,
    quote,
    onReport,
  }: {
    item: GroupMessage;
    quote: ReactNode;
    onReport: (m: GroupMessage) => void;
  }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return (
      <>
        {quote}
        <Text onLongPress={() => onReport(item)}>{`mesaj:${item.body}${item.hasSpoiler ? " (spoiler)" : ""}`}</Text>
      </>
    );
  },
}));

const GROUP: GroupSummary = {
  id: "g1",
  name: "Film gecesi",
  role: "owner",
  media: null,
  list: null,
  memberCount: 1,
  memberAvatars: [],
  lastMessage: null,
  unread: 0,
  updatedAt: "2026-12-01T00:00:00Z",
};
const msg = (id: string, body: string, p: Partial<GroupMessage> = {}): GroupMessage => ({
  id,
  senderId: "u2",
  body,
  hasSpoiler: false,
  createdAt: "2026-12-01T00:00:00Z",
  meme: null,
  media: null,
  ...p,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMyGroups).mockResolvedValue([GROUP]);
  jest.mocked(getGroupMessages).mockResolvedValue([msg("1", "selam")]);
});

it("üye olunmayan grupta erişim yok mesajı", async () => {
  jest.mocked(getMyGroups).mockResolvedValue([]);
  await render(<GroupChatScreen />);
  await waitFor(() => expect(screen.getByText(t("groupChat.noAccess"))).toBeTruthy());
});

it("spoiler işaretli mesaj gönderir, sonra kutu ve işaret sıfırlanır", async () => {
  jest.mocked(sendGroupMessage).mockResolvedValue(msg("2", "sonu şaşırtıcı", { senderId: "me", hasSpoiler: true }));
  await render(<GroupChatScreen />);
  await waitFor(() => expect(screen.getByText("mesaj:selam")).toBeTruthy());
  await fireEvent.press(screen.getByLabelText(t("groupChat.markSpoiler")));
  expect(screen.getByText(t("groupChat.spoilerBanner"))).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("groupChat.spoilerPlaceholder")), "sonu şaşırtıcı");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendGroupMessage).toHaveBeenCalledWith(
    "g1",
    "sonu şaşırtıcı",
    true,
    undefined,
    undefined,
    undefined,
    undefined,
  );
  await waitFor(() => expect(screen.getByText("mesaj:sonu şaşırtıcı (spoiler)")).toBeTruthy());
  expect(screen.queryByText(t("groupChat.spoilerBanner"))).toBeNull();
  expect(screen.getByPlaceholderText(t("recommendationChat.placeholder")).props.value).toBe("");
});

it("canlı gelen mesaj eklenir, aynı mesaj iki kez gösterilmez", async () => {
  await render(<GroupChatScreen />);
  await waitFor(() => expect(screen.getByText("mesaj:selam")).toBeTruthy());
  const onMessage = jest.mocked(subscribeGroup).mock.calls.at(-1)![1];
  await act(async () => {
    onMessage(msg("3", "yeni"));
    onMessage(msg("3", "yeni"));
  });
  expect(screen.getAllByText("mesaj:yeni")).toHaveLength(1);
});

it("gönderilemezse hata gösterir, metin kalır", async () => {
  jest.mocked(sendGroupMessage).mockRejectedValue(new Error("ağ"));
  await render(<GroupChatScreen />);
  await waitFor(() => expect(screen.getByText("mesaj:selam")).toBeTruthy());
  const input = screen.getByPlaceholderText(t("recommendationChat.placeholder"));
  await fireEvent.changeText(input, "merhaba");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  await waitFor(() => expect(screen.getByText(t("communityComments.sendFailed"))).toBeTruthy());
  expect(screen.getByPlaceholderText(t("recommendationChat.placeholder")).props.value).toBe("merhaba");
});

it("gruptan ayrılma onay ister, sonra gelen kutusuna döner", async () => {
  jest.mocked(removeMember).mockResolvedValue(undefined);
  await render(<GroupChatScreen />);
  await waitFor(() => expect(screen.getByText(t("groupInfo.leave"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("groupInfo.leave")));
  expect(removeMember).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("groupInfo.confirmLeave")));
  expect(removeMember).toHaveBeenCalledWith("g1", "me");
  expect(router.dismissTo).toHaveBeenCalledWith({ pathname: "/inbox", params: { tab: "groups" } });
});

it("mesaja basılı tutup yanıtlanır; spoiler alıntıda açılmaz", async () => {
  jest.mocked(getGroupMessages).mockResolvedValue([msg("1", "katil uşak", { hasSpoiler: true })]);
  jest.mocked(sendGroupMessage).mockResolvedValue(msg("2", "yok artık", { senderId: "me", replyTo: "1" }));
  await render(<GroupChatScreen />);
  await fireEvent(await screen.findByText("mesaj:katil uşak (spoiler)"), "longPress");
  await fireEvent.press(screen.getByText(t("recommendationChat.reply")));
  expect(screen.getByText(t("recommendationChat.replySpoiler"))).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "yok artık");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendGroupMessage).toHaveBeenCalledWith("g1", "yok artık", false, undefined, undefined, undefined, "1");
  await screen.findByText("mesaj:yok artık");
  // Yazma alanındaki kapanır, mesajdaki kalır.
  expect(screen.getAllByText(t("recommendationChat.replySpoiler"))).toHaveLength(1);
  expect(screen.queryByText("katil uşak")).toBeNull();
});

it("kurucu başkasının mesajını onayla siler; üyede bu seçenek yok", async () => {
  await render(<GroupChatScreen />);
  await fireEvent(await screen.findByText("mesaj:selam"), "longPress");
  await fireEvent.press(screen.getByText(t("chatDelete.message")));
  expect(screen.getByText(t("chatDelete.adminWarning"))).toBeTruthy();
  expect(removeGroupMessage).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("chatDelete.confirm")));
  expect(removeGroupMessage).toHaveBeenCalledWith("1");
  await waitFor(() => expect(screen.queryByText("mesaj:selam")).toBeNull());
  await screen.unmount();

  jest.mocked(getMyGroups).mockResolvedValue([{ ...GROUP, role: "member" }]);
  await render(<GroupChatScreen />);
  await fireEvent(await screen.findByText("mesaj:selam"), "longPress");
  expect(screen.getByText(t("feedMenu.report"))).toBeTruthy();
  expect(screen.queryByText(t("chatDelete.message"))).toBeNull();
});

it("grupta tek başınaysa davet kartı çıkar", async () => {
  await render(<GroupChatScreen />);
  expect(await screen.findByText("davet kartı")).toBeTruthy();
});
