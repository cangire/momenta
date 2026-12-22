import { render, screen } from "@testing-library/react-native";

import { GroupMessageRow } from "@/components/group-chat/message-row";
import type { GroupMessage } from "@/lib/groups";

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
const show = (post: GroupMessage["post"]) =>
  render(
    <GroupMessageRow
      item={{ ...item, post }}
      prevSenderId={undefined}
      isLastMine={false}
      myId="me"
      members={new Map()}
      revealed={new Set()}
      setRevealed={jest.fn()}
      seen={new Map()}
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
