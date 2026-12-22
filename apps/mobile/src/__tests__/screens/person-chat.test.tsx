import type { ChatMessage, RecommendationThread } from "@momenta/shared";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import InboxScreen from "@/app/(app)/inbox";
import RecommendationChat from "@/app/(app)/recommendation/[id]";
import { t } from "@/lib/i18n";
import { getMessages, getThreads, markThreadsRead, sendMessage, subscribeConversation } from "@/lib/social";

const mockParams: { id?: string; tab?: string } = {};
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    Stack: { Screen: () => null },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
const mockUnread = { refresh: jest.fn() };
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => mockUnread }));
jest.mock("@/lib/groups", () => ({ getMyGroups: () => Promise.resolve([]) }));
jest.mock("@/lib/klipy", () => ({ klipyCustomerId: () => "", klipyShared: jest.fn() }));
jest.mock("@/lib/social", () => ({
  getHideReadReceipts: () => Promise.resolve(false),
  getMessages: jest.fn(),
  getThreads: jest.fn(),
  markThreadsRead: jest.fn(() => Promise.resolve()),
  sendMessage: jest.fn(),
  subscribeConversation: jest.fn(() => () => {}),
}));
jest.mock("@/components/groups-list", () => ({ GroupsList: () => null }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/meme-picker", () => ({ MemePicker: () => null }));
jest.mock("@/components/poll-card", () => ({
  PollCard: ({ pollId }: { pollId: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>{`anket:${pollId}`}</Text>;
  },
}));
jest.mock("@/components/poll-sheet", () => ({
  PollSheet: ({ recommendationId, onCreated }: { recommendationId: string; onCreated: () => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text onPress={onCreated}>{`anket aç:${recommendationId}`}</Text>;
  },
}));
jest.mock("@/components/meme-view", () => ({ MemeView: () => null }));
jest.mock("@/components/chat-gif", () => ({ ChatGifView: () => null }));

const rec = (id: string, title: string, direction: "received" | "sent", createdAt: string, unread = 0) =>
  ({
    id,
    direction,
    createdAt,
    note: null,
    recReadAt: "x",
    other: { id: "o", username: "ayse", displayName: "Ayşe", avatarUrl: null },
    media: { id: `m-${id}`, type: "movie", title, posterUrl: null, year: 2021 },
    list: null,
    lastMessage: null,
    unread,
  }) as RecommendationThread;
const msg = (id: string, recommendationId: string, senderId: string, createdAt: string) =>
  ({ id, recommendationId, senderId, body: `mesaj ${id}`, createdAt, readAt: null, meme: null }) as ChatMessage;

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(getThreads)
    .mockResolvedValue([
      rec("r2", "Dune", "received", "2026-12-03T00:00:00Z", 1),
      rec("r1", "Heat", "sent", "2026-12-01T00:00:00Z"),
      { ...rec("r9", "Başkası", "received", "2026-12-02T00:00:00Z"), other: { id: "z", username: "z" } } as never,
    ]);
  jest.mocked(getMessages).mockResolvedValue([msg("a", "r1", "o", "2026-12-02T00:00:00Z")]);
  jest
    .mocked(sendMessage)
    .mockImplementation((_, id) => Promise.resolve(msg("yeni", id, "me", "2026-12-20T00:00:00Z")));
});

it("mesaj kutusunda kişi başına tek satır var, Gelen / Gönderilen yok", async () => {
  await render(<InboxScreen />);
  expect(await screen.findAllByText("Ayşe")).toHaveLength(1);
  expect(screen.getByText(`${t("inbox.recommendedToYou")}: Dune`)).toBeTruthy();
  expect(screen.getByText(new RegExp(`^${t("inbox.people")}`))).toBeTruthy();
  expect(screen.getByText(new RegExp(`^${t("inbox.groups")}`))).toBeTruthy();
});

it("kişinin bütün önerileri tek sohbette; okunmamışlar okundu olur, mesaj son konuya yazılır", async () => {
  mockParams.id = "r2";
  await render(<RecommendationChat />);
  expect(await screen.findByText("Dune")).toBeTruthy();
  expect(screen.getByText("Heat")).toBeTruthy();
  expect(screen.getByText("mesaj a")).toBeTruthy();
  expect(screen.queryByText("Başkası")).toBeNull();
  expect(getMessages).toHaveBeenCalledWith(["r2", "r1"]);
  expect(markThreadsRead).toHaveBeenCalledWith("me", ["r2"]);

  await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "selam");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendMessage).toHaveBeenCalledWith("me", "r2", "selam", undefined);
});

it("eski önerinin bağlantısı aynı sohbeti açar ve yanıtı o öneriye yazar", async () => {
  mockParams.id = "r1";
  await render(<RecommendationChat />);
  expect(await screen.findByText(t("recommendationChat.replyingTo", { title: "Heat" }))).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "selam");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendMessage).toHaveBeenCalledWith("me", "r1", "selam", undefined);
  // Gönderince yanıt kapanır; mesajın üstünde hangi öneriyle ilgili olduğu yazar.
  expect(screen.queryByText(t("recommendationChat.replyingTo", { title: "Heat" }))).toBeNull();
  expect(screen.getAllByText("Heat")).toHaveLength(2);
});

it("canlı gelen mesaj görünür; başka sohbetin mesajı görünmez", async () => {
  mockParams.id = "r2";
  await render(<RecommendationChat />);
  await screen.findByText("Dune");
  const on = jest.mocked(subscribeConversation).mock.calls[0][2];
  await act(async () => {
    on.message(msg("canlı", "r1", "o", "2026-12-10T00:00:00Z"));
    on.message(msg("yabancı", "r9", "z", "2026-12-10T00:00:00Z"));
  });
  expect(screen.getByText("mesaj canlı")).toBeTruthy();
  expect(screen.queryByText("mesaj yabancı")).toBeNull();
  expect(markThreadsRead).toHaveBeenLastCalledWith("me", ["r1"]);
});

it("kişi sohbetinde anket açılır; mesajda soru metni yerine kart görünür", async () => {
  mockParams.id = "r2";
  await render(<RecommendationChat />);
  await screen.findByText("Dune");
  await fireEvent.press(screen.getByLabelText(t("poll.new")));
  jest
    .mocked(getMessages)
    .mockResolvedValue([{ ...msg("p", "r2", "me", "2026-12-21T00:00:00Z"), body: "Hangisi?", pollId: "p1" }]);
  await fireEvent.press(screen.getByText("anket aç:r2"));
  expect(await screen.findByText("anket:p1")).toBeTruthy();
  expect(screen.queryByText("Hangisi?")).toBeNull();
  expect(screen.queryByText("anket aç:r2")).toBeNull();
});
