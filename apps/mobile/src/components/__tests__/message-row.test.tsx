import { fireEvent, render, screen } from "@testing-library/react-native";

import { GroupMessageRow } from "@/components/group-chat/message-row";
import { asDeletedGroupMessage, asReportedGroupMessage, type GroupMessage } from "@/lib/groups";
import { t } from "@/lib/i18n";
import type { MessageReaction } from "@/lib/message-reactions";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/components/meme-view", () => ({ MemeView: () => null }));
jest.mock("@/components/poll-card", () => ({
  PollCard: ({ pollId }: { pollId: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>{`anket:${pollId}`}</Text>;
  },
}));
jest.mock("@/components/group-chat/post-card", () => ({
  ChatPostCard: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>paylaşım</Text>;
  },
}));

const item: GroupMessage = {
  id: "1",
  senderId: "u2",
  body: "Hangisi?",
  hasSpoiler: false,
  createdAt: "2026-12-01T00:00:00Z",
  meme: null,
  media: null,
};
const onDelete = jest.fn();
const onReactions = jest.fn();
let reactions: MessageReaction[] = [];
const onReport = jest.fn();
const show = (post: GroupMessage["post"], over: Partial<GroupMessage> = {}) =>
  render(
    <GroupMessageRow
      item={{ ...item, post, ...over }}
      prevSenderId={undefined}
      isLastMine={false}
      myId="me"
      members={new Map()}
      revealed={new Set()}
      setRevealed={jest.fn()}
      seen={new Map()}
      onDelete={onDelete}
      onReport={onReport}
      reactions={reactions}
      onReactions={onReactions}
      onPlan={jest.fn()}
    />,
  );

it("anket mesajı kartla çizilir, metni tekrarlanmaz", async () => {
  await show({ type: "poll", id: "p1" });
  expect(screen.getByText("anket:p1")).toBeTruthy();
  expect(screen.queryByText("Hangisi?")).toBeNull();
  expect(screen.queryByText("paylaşım")).toBeNull();
});

it("diğer paylaşımlar paylaşım kartıyla ve metniyle", async () => {
  await show({ type: "post", id: "x" });
  expect(screen.getByText("paylaşım")).toBeTruthy();
  expect(screen.getByText("Hangisi?")).toBeTruthy();
});

it("kendi mesajına basılı tutunca silme, başkasınınkine şikâyet açılır", async () => {
  onDelete.mockClear();
  await show(null);
  await fireEvent(screen.getByText("Hangisi?"), "longPress");
  expect(onDelete).not.toHaveBeenCalled();
  expect(onReport).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  await screen.unmount();
  await show(null, { senderId: "me" });
  await fireEvent(screen.getByText("Hangisi?"), "longPress");
  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
});

it("silinen mesajın içeriği yok, izi var; yeniden silinemez", async () => {
  onDelete.mockClear();
  await show(null, asDeletedGroupMessage({ ...item, senderId: "me", hasSpoiler: true }));
  expect(screen.queryByText("Hangisi?")).toBeNull();
  await fireEvent(screen.getByText(t("chatDelete.deleted")), "longPress");
  expect(onDelete).not.toHaveBeenCalled();
});

it("şikâyet ettiğin mesajın içeriği görünmez, yeniden şikâyet edilemez", async () => {
  onReport.mockClear();
  await show(null, asReportedGroupMessage(item));
  expect(screen.queryByText("Hangisi?")).toBeNull();
  await fireEvent(screen.getByText(t("chatReport.reported")), "longPress");
  expect(onReport).not.toHaveBeenCalled();
});

it("tepkiler balonun altında sayısıyla görünür, dokununca kimin verdiği açılır; silinen mesajda görünmez", async () => {
  reactions = [
    { id: "a", messageId: "1", userId: "u2", value: "😂" },
    { id: "b", messageId: "1", userId: "me", value: "😂" },
    { id: "c", messageId: "1", userId: "u3", value: "❤️" },
  ];
  await show(null);
  expect(screen.getByText("😂 ❤️")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(`${t("messageReactions.title")}: 😂 2, ❤️ 1`));
  expect(onReactions).toHaveBeenCalled();
  await screen.unmount();
  await show(null, asDeletedGroupMessage(item));
  expect(screen.queryByText("😂 ❤️")).toBeNull();
  reactions = [];
});
