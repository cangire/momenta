import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { CommunityComments } from "@/components/community-comments";
import { getComments, postComment } from "@/lib/community";
import { t } from "@/lib/i18n";
import { klipyShared } from "@/lib/klipy";

const mockGif = { kind: "gif", slug: "dans", url: "https://static.klipy.com/a.webp", width: 2, height: 1 };
const mockMeme = { id: "m1", imageUrl: "https://x/m.jpg", aspect: 1, topText: null, bottomText: null };

type MockPicker = {
  visible: boolean;
  onPick: (id: string, m: unknown) => void;
  onPickGif: (g: unknown, q: string) => void;
};
jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/community", () => ({
  getComments: jest.fn(),
  postComment: jest.fn(),
  deleteComment: jest.fn(),
  setCommentLike: jest.fn(),
}));
jest.mock("@/lib/social", () => ({ canCommentOn: jest.fn().mockResolvedValue(true) }));
jest.mock("@/lib/klipy", () => ({ klipyShared: jest.fn(), klipyCustomerId: () => "kod" }));
jest.mock("@/components/report-sheet", () => ({ ReportSheet: () => null }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/chat-gif", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return { ChatGifView: ({ gif }: { gif: { slug: string } }) => <Text>{`gif:${gif.slug}`}</Text> };
});
jest.mock("@/components/meme-view", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return {
    MemeView: ({ meme, spoiler }: { meme: { id: string }; spoiler?: boolean }) => (
      <Text>{`anlık:${meme.id}${spoiler ? ":kapalı" : ""}`}</Text>
    ),
  };
});
jest.mock("@/components/meme-picker", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return {
    MemePicker: ({ visible, onPick, onPickGif }: MockPicker) =>
      visible
        ? [
            <Text key="g" onPress={() => onPickGif(mockGif, "dans")}>
              gif seç
            </Text>,
            <Text key="m" onPress={() => onPick("m1", mockMeme)}>
              anlık seç
            </Text>,
          ]
        : null,
  };
});

const comment = (id: string, over: object = {}) => ({
  id,
  createdAt: new Date().toISOString(),
  body: "",
  isCritique: false,
  user: { id: "u2", username: "ali", displayName: "Ali", avatarUrl: null },
  ...over,
});
const show = async (list: object[] = [], props: object = {}) => {
  jest.mocked(getComments).mockResolvedValue(list as never);
  await render(<CommunityComments targetType="post" targetId="p1" ownerId="me" {...props} />);
};
const send = () => fireEvent.press(screen.getByText(t("common.send")));
const open = () => fireEvent.press(screen.getByLabelText(t("communityComments.addGif")));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(postComment).mockResolvedValue(undefined);
});

it("yazısız GIF gönderilir ve KLIPY'ye bildirilir", async () => {
  await show();
  await send();
  expect(postComment).not.toHaveBeenCalled();
  await open();
  await fireEvent.press(screen.getByText("gif seç"));
  expect(screen.getByText("gif:dans")).toBeTruthy();
  await send();
  await waitFor(() => expect(screen.queryByText("gif:dans")).toBeNull());
  expect(postComment).toHaveBeenCalledWith("post", "p1", "", false, null, { gif: mockGif });
  expect(klipyShared).toHaveBeenCalledWith("gifs", "dans", "kod", "dans");
});

it("anlık eklenir, kaldırılabilir; gönderilemezse ek yerinde kalır", async () => {
  await show();
  await open();
  await fireEvent.press(screen.getByText("anlık seç"));
  await fireEvent.press(screen.getByLabelText(t("communityComments.removeAttachment")));
  expect(screen.queryByText("anlık:m1")).toBeNull();
  await fireEvent.press(screen.getByText("anlık seç"));
  jest.mocked(postComment).mockRejectedValue(new Error("olmadı"));
  await send();
  expect(await screen.findByText("olmadı")).toBeTruthy();
  expect(screen.getByText("anlık:m1")).toBeTruthy();
  expect(postComment).toHaveBeenCalledWith("post", "p1", "", false, null, { memeId: "m1" });
  expect(klipyShared).not.toHaveBeenCalled();
});

it("ekler yorumda görünür: spoiler'lı anlık kapalı, kaldırılan anlık notla", async () => {
  await show([
    comment("1", { gif: mockGif }),
    comment("2", { meme: { ...mockMeme, hasSpoiler: true } }),
    comment("3", { memeGone: true }),
  ]);
  expect(await screen.findByText("gif:dans")).toBeTruthy();
  expect(screen.getByText("anlık:m1:kapalı")).toBeTruthy();
  expect(screen.getByText(t("communityComments.memeGone"))).toBeTruthy();
});

it("içeriği bitirmeyene ek de kapalı gelir", async () => {
  await show([comment("1", { gif: mockGif })], { spoilerGuard: true });
  await fireEvent.press(await screen.findByText(t("communityComments.mightSpoil")));
  expect(screen.getByText("gif:dans")).toBeTruthy();
});
