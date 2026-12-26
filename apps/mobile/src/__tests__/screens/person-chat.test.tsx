import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ChatMessage, RecommendationThread } from "@momenta/shared";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import InboxScreen from "@/app/(app)/inbox";
import RecommendationChat from "@/app/(app)/recommendation/[id]";
import { t } from "@/lib/i18n";
import { getMyGroups, removeMember } from "@/lib/groups";
import { getReactions, reactToMessage, subscribeReactions } from "@/lib/message-reactions";
import { router } from "expo-router";
import {
  blockUser,
  clearConversation,
  deleteMessage,
  getMessages,
  getThreads,
  markThreadsRead,
  report,
  listMutuals,
  sendMessage,
  startChat,
  subscribeConversation,
} from "@/lib/social";

const mockParams: { id?: string; tab?: string } = {};
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    Stack: { Screen: () => null },
    router: { dismissTo: jest.fn(), push: jest.fn() },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/message-reactions", () => ({
  ...jest.requireActual("@/lib/message-reactions"),
  getReactions: jest.fn(() => Promise.resolve([])),
  reactToMessage: jest.fn(() => Promise.resolve("yeni")),
  subscribeReactions: jest.fn(() => () => {}),
}));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
const mockUnread = { refresh: jest.fn() };
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => mockUnread }));
jest.mock("@/lib/groups", () => ({ getMyGroups: jest.fn(), removeMember: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/klipy", () => ({ klipyAvailable: true, klipyCustomerId: () => "", klipyShared: jest.fn() }));
jest.mock("@/components/reaction-sheet", () => ({
  ReactionSheet: ({ visible, onPick }: { visible: boolean; onPick: (s: object) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return visible ? <Text onPress={() => onPick({ kind: "sticker", url: "k" })}>çıkartmalar</Text> : null;
  },
}));
jest.mock("@/lib/social", () => ({
  REPORT_REASONS: ["Spam", "Taciz veya hakaret"],
  blockUser: jest.fn(() => Promise.resolve()),
  report: jest.fn(() => Promise.resolve()),
  clearConversation: jest.fn(),
  deleteMessage: jest.fn(),
  getHideReadReceipts: () => Promise.resolve(false),
  getMessages: jest.fn(),
  getThreads: jest.fn(),
  listMutuals: jest.fn(() => Promise.resolve([])),
  startChat: jest.fn(() => Promise.resolve("d1")),
  POST_BODY: "🔗",
  markThreadsRead: jest.fn(() => Promise.resolve()),
  sendMessage: jest.fn(),
  subscribeConversation: jest.fn(() => () => {}),
}));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/group-chat/post-card", () => ({
  ChatPostCard: ({ post }: { post: { id: string } }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>paylaşım {post.id}</Text>;
  },
}));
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
jest.mock("@/components/chat-gif", () => ({ ChatGifView: () => null, KlipyWatermark: () => null }));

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
const quoteOf = (title: string) => t("recommendationChat.replyingTo", { title });
const msg = (id: string, recommendationId: string, senderId: string, createdAt: string) =>
  ({ id, recommendationId, senderId, body: `mesaj ${id}`, createdAt, readAt: null, meme: null }) as ChatMessage;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.mocked(getMyGroups).mockResolvedValue([]);
  jest.mocked(clearConversation).mockResolvedValue();
  jest.mocked(deleteMessage).mockResolvedValue();
  mockParams.tab = undefined;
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
  // Kartta bir kez, onu yanıtlayan mesajın içindeki alıntıda bir kez.
  expect(screen.getAllByText("Heat")).toHaveLength(2);
  expect(screen.getByLabelText(quoteOf("Heat"))).toBeTruthy();
  expect(screen.getByText("mesaj a")).toBeTruthy();
  expect(screen.queryByText("Başkası")).toBeNull();
  expect(getMessages).toHaveBeenCalledWith(["r2", "r1"]);
  expect(markThreadsRead).toHaveBeenCalledWith("me", ["r2"]);

  await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "selam");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendMessage).toHaveBeenCalledWith("me", "r2", "selam", undefined, null);
});

it("eski önerinin bağlantısı aynı sohbeti açar ve yanıtı o öneriye yazar", async () => {
  mockParams.id = "r1";
  await render(<RecommendationChat />);
  // Yazma alanının üstünde neyin yanıtlandığı görünür, çarpıyla vazgeçilir.
  expect(await screen.findByLabelText(t("common.close"))).toBeTruthy();
  expect(screen.getAllByText("Heat")).toHaveLength(3);
  await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "selam");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendMessage).toHaveBeenCalledWith("me", "r1", "selam", undefined, { kind: "rec", id: "r1" });
  // Gönderince yanıt kapanır; mesajın içinde hangi öneriyi yanıtladığı yazar.
  expect(screen.queryByLabelText(t("common.close"))).toBeNull();
  expect(screen.getAllByLabelText(quoteOf("Heat"))).toHaveLength(2);
});

it("en son öneriyi yanıtlayınca da mesajda neyi yanıtladığı görünür", async () => {
  mockParams.id = "r2";
  await render(<RecommendationChat />);
  await screen.findByText("Dune");
  await fireEvent.press(screen.getAllByText(t("recommendationChat.reply"))[1]);
  await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "izledim");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(sendMessage).toHaveBeenCalledWith("me", "r2", "izledim", undefined, { kind: "rec", id: "r2" });
  expect(await screen.findByLabelText(quoteOf("Dune"))).toBeTruthy();
});

describe("mesaja yanıt", () => {
  it("basılı tutup Yanıtla deyince o mesajın konusuna yazılır, balonda alıntısı görünür", async () => {
    mockParams.id = "r2";
    jest
      .mocked(sendMessage)
      .mockResolvedValueOnce({ ...msg("yeni", "r1", "me", "2026-12-20T00:00:00Z"), replyTo: "a" });
    await render(<RecommendationChat />);
    await fireEvent(await screen.findByText("mesaj a"), "longPress");
    const reply = screen.getAllByText(t("recommendationChat.reply"));
    await fireEvent.press(reply.at(-1)!);
    // Yazma alanının üstünde: kimin mesajı, ne yazıyor.
    expect(screen.getAllByText("mesaj a")).toHaveLength(2);
    expect(screen.getByLabelText(t("common.close"))).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "evet");
    await fireEvent.press(screen.getByLabelText(t("common.send")));
    expect(sendMessage).toHaveBeenCalledWith("me", "r1", "evet", undefined, { kind: "message", id: "a" });
    expect(await screen.findByLabelText(quoteOf("mesaj a"))).toBeTruthy();
    expect(screen.queryByLabelText(t("common.close"))).toBeNull();
  });

  it("silinen mesajın metni alıntıda da kalmaz; yüklenmemiş mesajın içeriği yazmaz", async () => {
    mockParams.id = "r2";
    jest
      .mocked(getMessages)
      .mockResolvedValue([
        msg("a", "r2", "o", "2026-12-04T00:00:00Z"),
        { ...msg("b", "r2", "me", "2026-12-05T00:00:00Z"), replyTo: "a" },
        { ...msg("c", "r2", "me", "2026-12-06T00:00:00Z"), replyTo: "çok eski" },
      ]);
    await render(<RecommendationChat />);
    expect(await screen.findByLabelText(quoteOf("mesaj a"))).toBeTruthy();
    expect(screen.getByText(t("recommendationChat.replyHidden"))).toBeTruthy();
    const on = jest.mocked(subscribeConversation).mock.calls[0][2];
    await act(async () => on.update({ ...msg("a", "r2", "o", "2026-12-04T00:00:00Z"), body: "🚫", deleted: true }));
    expect(screen.queryByText("mesaj a")).toBeNull();
    expect(screen.getByLabelText(quoteOf(t("chatDelete.deleted")))).toBeTruthy();
  });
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

it("kendi mesajını onaylayınca siler, içeriği gider; karşı tarafın mesajında silme yok", async () => {
  mockParams.id = "r2";
  jest
    .mocked(getMessages)
    .mockResolvedValue([msg("a", "r2", "o", "2026-12-04T00:00:00Z"), msg("b", "r2", "me", "2026-12-05T00:00:00Z")]);
  await render(<RecommendationChat />);
  await fireEvent(await screen.findByText("mesaj a"), "longPress");
  expect(screen.queryByText(t("chatDelete.message"))).toBeNull();

  await fireEvent(screen.getByText("mesaj b"), "longPress");
  await fireEvent.press(screen.getByText(t("chatDelete.message")));
  expect(screen.getByText(t("chatDelete.messageWarning"))).toBeTruthy();
  expect(deleteMessage).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("chatDelete.confirm")));
  expect(deleteMessage).toHaveBeenCalledWith("b");
  expect(await screen.findByText(t("chatDelete.deleted"))).toBeTruthy();
  expect(screen.queryByText("mesaj b")).toBeNull();
});

it("karşı tarafın mesajını şikâyet edince içeriği gizlenir, engellemek isteyip istemediği sorulur", async () => {
  mockParams.id = "r2";
  await render(<RecommendationChat />);
  await fireEvent(await screen.findByText("mesaj a"), "longPress");
  await fireEvent.press(screen.getByText(t("feedMenu.report")));
  expect(screen.getByText(t("chatReport.note"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("reportSheet.reasonHarassment")));
  await fireEvent.press(screen.getByText(t("common.send")));
  expect(report).toHaveBeenCalledWith("me", "message", "a", "Taciz veya hakaret");
  expect(await screen.findByText(t("chatReport.askBlock", { name: "Ayşe" }))).toBeTruthy();
  expect(screen.queryByText("mesaj a")).toBeNull();
  expect(screen.getByText(t("chatReport.reported"))).toBeTruthy();
  expect(blockUser).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText(t("userScreen.block")));
  expect(blockUser).toHaveBeenCalledWith("me", "o");
  expect(router.dismissTo).toHaveBeenCalledWith("/inbox");
});

it("mesaj kısıtı varsa nedenini söyler", async () => {
  mockParams.id = "r2";
  jest.mocked(sendMessage).mockRejectedValue({ message: "messaging_restricted" });
  await render(<RecommendationChat />);
  await fireEvent.changeText(await screen.findByPlaceholderText(t("recommendationChat.placeholder")), "selam");
  await fireEvent.press(screen.getByLabelText(t("common.send")));
  expect(await screen.findByText(t("chatReport.restricted"))).toBeTruthy();
});

it("karşı taraf mesajını silince içeriği canlı kalkar", async () => {
  mockParams.id = "r2";
  await render(<RecommendationChat />);
  await screen.findByText("mesaj a");
  const on = jest.mocked(subscribeConversation).mock.calls[0][2];
  await act(async () => on.update({ ...msg("a", "r1", "o", "2026-12-02T00:00:00Z"), body: "🚫", deleted: true }));
  expect(screen.queryByText("mesaj a")).toBeNull();
  expect(screen.getByText(t("chatDelete.deleted"))).toBeTruthy();
});

it("sohbete basılı tutup silince listeden kalkar; hata olursa kalır ve söylenir", async () => {
  await render(<InboxScreen />);
  const remove = async () => {
    await fireEvent(await screen.findByText("Ayşe"), "longPress");
    await fireEvent.press(screen.getByText(t("chatDelete.conversation")));
    await fireEvent.press(screen.getByText(t("chatDelete.confirm")));
  };
  jest.mocked(clearConversation).mockRejectedValueOnce(new Error("ağ"));
  await remove();
  expect(await screen.findByText(t("chatDelete.failed"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("common.cancel")));
  await remove();
  expect(clearConversation).toHaveBeenLastCalledWith("o");
  expect(screen.queryByText("Ayşe")).toBeNull();
  expect(screen.getByText("z")).toBeTruthy();
});

const group = (id: string, name: string) =>
  ({
    id,
    name,
    media: null,
    list: null,
    memberCount: 2,
    memberAvatars: [],
    lastMessage: null,
    unread: 0,
    updatedAt: "2026-12-01T00:00:00Z",
  }) as never;

it("arama azken yok; çoğalınca kişi ve grup adında arar, sekmede bulunan sayısı yazar", async () => {
  await render(<InboxScreen />);
  await screen.findByText("Ayşe");
  expect(screen.queryByPlaceholderText(t("inbox.search"))).toBeNull();
  await screen.unmount();

  jest.mocked(getMyGroups).mockResolvedValue(["Işık grubu", "b", "c", "d", "e", "f"].map((n, i) => group(`g${i}`, n)));
  await render(<InboxScreen />);
  const input = await screen.findByPlaceholderText(t("inbox.search"));
  await fireEvent.changeText(input, "AYSE");
  expect(screen.getByText("Ayşe")).toBeTruthy();
  expect(screen.queryByText("z")).toBeNull();
  await fireEvent.changeText(input, "isik");
  expect(screen.getByText(t("inbox.noMatch"))).toBeTruthy();
  await fireEvent.press(screen.getByText(`${t("inbox.groups")} · 1`));
  expect(screen.getByText("Işık grubu")).toBeTruthy();
  expect(screen.queryByText(t("groupsList.newGroup"))).toBeNull();
});

it("gruba basılı tutup ayrılınca listeden kalkar", async () => {
  mockParams.tab = "groups";
  jest.mocked(getMyGroups).mockResolvedValue([group("g1", "Film gecesi")]);
  await render(<InboxScreen />);
  await fireEvent(await screen.findByText("Film gecesi"), "longPress");
  await fireEvent.press(screen.getByText(t("groupInfo.leave")));
  await fireEvent.press(screen.getByText(t("groupInfo.confirmLeave")));
  expect(removeMember).toHaveBeenCalledWith("g1", "me");
  expect(screen.queryByText("Film gecesi")).toBeNull();
});

describe("mesaja tepki", () => {
  const label = (text: string) => `${t("messageReactions.title")}: ${text}`;
  const pick = (emoji: string) => t("messageReactions.react", { emoji });
  const open = async () => {
    mockParams.id = "r2";
    await render(<RecommendationChat />);
    await fireEvent(await screen.findByText("mesaj a"), "longPress");
  };

  it("basılı tutup seçince hemen görünür; aynı tepkiye yeniden basınca kalkar", async () => {
    await open();
    expect(getReactions).toHaveBeenCalledWith(false, ["r2", "r1"]);
    expect(screen.getByText(t("feedMenu.report"))).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(pick("❤️")));
    expect(reactToMessage).toHaveBeenCalledWith("a", "message", "❤️");
    expect(await screen.findByLabelText(label("❤️ 1"))).toBeTruthy();
    expect(screen.queryByText(t("feedMenu.report"))).toBeNull();

    await fireEvent(screen.getByText("mesaj a"), "longPress");
    await fireEvent.press(screen.getByLabelText(pick("❤️")));
    expect(reactToMessage).toHaveBeenLastCalledWith("a", "message", null);
    expect(screen.queryByLabelText(label("❤️ 1"))).toBeNull();
  });

  it("kaydedilemezse geri alınır ve söylenir", async () => {
    jest.mocked(reactToMessage).mockRejectedValueOnce(new Error("ağ"));
    await open();
    await fireEvent.press(screen.getByLabelText(pick("😂")));
    expect(await screen.findByText(t("messageReactions.failed"))).toBeTruthy();
    expect(screen.queryByLabelText(label("😂 1"))).toBeNull();
  });

  it("karşı tarafın tepkisi canlı gelir ve kalkar; dokununca kimin verdiği yazar", async () => {
    mockParams.id = "r2";
    await render(<RecommendationChat />);
    await screen.findByText("mesaj a");
    const live = jest.mocked(subscribeReactions).mock.calls.at(-1)![0];
    await act(async () => live.set({ id: "x", messageId: "a", userId: "o", value: "🔥" }));
    await fireEvent.press(screen.getByLabelText(label("🔥 1")));
    expect(screen.getByText(t("messageReactions.title"))).toBeTruthy();
    expect(screen.getByText("Ayşe")).toBeTruthy();
    expect(screen.queryByText(t("messageReactions.remove"))).toBeNull();
    await act(async () => live.removed("x"));
    expect(screen.queryByLabelText(label("🔥 1"))).toBeNull();
  });

  it("çıkartma da tepki olur", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText(t("messageReactions.more")));
    await fireEvent.press(await screen.findByText("çıkartmalar"));
    expect(reactToMessage).toHaveBeenCalledWith("a", "message", { kind: "sticker", url: "k" });
    expect(await screen.findByLabelText(label(`${t("messageReactions.sticker")} 1`))).toBeTruthy();
  });

  it("öneri kartına da basılı tutup tepki verilir", async () => {
    mockParams.id = "r2";
    await render(<RecommendationChat />);
    await fireEvent((await screen.findAllByText("Heat"))[0], "longPress");
    expect(screen.queryByText(t("feedMenu.report"))).toBeNull();
    await fireEvent.press(screen.getByLabelText(pick("👏")));
    expect(reactToMessage).toHaveBeenCalledWith("r1", "recommendation", "👏");
    expect(await screen.findByLabelText(label("👏 1"))).toBeTruthy();
  });

  it("kullandığın tepki menüde öne gelir ve hatırlanır", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText(pick("👏")));
    await screen.findByLabelText(label("👏 1"));
    await screen.unmount();
    await open();
    const row = screen.getAllByLabelText(new RegExp(pick("(👏|❤️)")));
    expect(row[0].props.accessibilityLabel).toBe(pick("👏"));
  });
});

describe("önerisiz sohbet", () => {
  const plain = { ...rec("d1", "", "sent", "2026-12-04T00:00:00Z"), media: null };

  it("kart ve yanıt satırı çıkmadan açılır, ilk mesaj yazılır", async () => {
    mockParams.id = "d1";
    jest.mocked(getThreads).mockResolvedValue([plain]);
    jest.mocked(getMessages).mockResolvedValue([]);
    await render(<RecommendationChat />);
    expect(await screen.findByText(t("recommendationChat.first", { name: "Ayşe" }))).toBeTruthy();
    expect(screen.queryByText(new RegExp(t("inbox.youRecommended")))).toBeNull();
    await fireEvent.changeText(screen.getByPlaceholderText(t("recommendationChat.placeholder")), "selam");
    await fireEvent.press(screen.getByLabelText(t("common.send")));
    expect(sendMessage).toHaveBeenCalledWith("me", "d1", "selam", undefined, null);
  });

  it("gönderilen paylaşım kartla görünür", async () => {
    mockParams.id = "d1";
    jest.mocked(getThreads).mockResolvedValue([plain]);
    jest
      .mocked(getMessages)
      .mockResolvedValue([
        { ...msg("p", "d1", "o", "2026-12-05T00:00:00Z"), body: "", post: { type: "post", id: "p1" } },
      ]);
    await render(<RecommendationChat />);
    expect(await screen.findByText("paylaşım p1")).toBeTruthy();
  });

  it("mesaj kutusunda: yeni mesaj kişi seçtirip sohbeti açar; paylaşımın önizlemesi yazılır", async () => {
    jest
      .mocked(getThreads)
      .mockResolvedValue([{ ...plain, lastMessage: { body: "🔗", at: "2026-12-05T00:00:00Z", fromMe: false } }]);
    jest.mocked(listMutuals).mockResolvedValue([{ id: "u5", username: "mert", displayName: "Mert", avatarUrl: null }]);
    await render(<InboxScreen />);
    expect(await screen.findByText(t("groupsList.shared"))).toBeTruthy();
    await fireEvent.press(screen.getByText(t("inbox.newMessage")));
    await fireEvent.press(await screen.findByText("Mert"));
    expect(startChat).toHaveBeenCalledWith("u5");
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({ pathname: "/recommendation/[id]", params: { id: "d1" } }),
    );
  });
});
