import type { FeedItem } from "@momenta/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { CommentPreviewList, FeedCard, isWide } from "@/components/feed-card";
import { sendPostToChat } from "@/lib/chat-posts";
import type { FeedGroup } from "@/lib/feed-groups";

jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  useFocusEffect: jest.fn(),
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/social", () => ({ postKey: () => "k", postStats: jest.fn(), commentPreviews: jest.fn() }));
jest.mock("@/components/send-to-chat-sheet", () => ({
  SendToChatSheet: ({ onSend }: { onSend: (id: string) => void }) => {
    onSend("g1");
    return null;
  },
}));
jest.mock("@/lib/chat-posts", () => ({ sendPostToChat: jest.fn() }));
jest.mock("@/components/meme-view", () => ({ MemeView: () => null }));
jest.mock("@/components/feed-card-menu", () => ({ FeedCardMenu: () => null }));

const review = (over: Partial<FeedItem> = {}): FeedGroup =>
  ({
    kind: "review",
    key: "r1",
    item: {
      kind: "review",
      user: { id: "u1", username: "elif", displayName: "Elif", avatarUrl: null },
      at: new Date().toISOString(),
      media: { id: "m1", type: "movie", title: "Dune", posterUrl: "https://x/a.jpg" },
      rating: 9,
      body: "Nefesimi tuttum.",
      hasSpoiler: false,
      ...over,
    },
  }) as unknown as FeedGroup;

it("yorumlu paylaşım geniş kapakla ve yorumun kendisiyle gösterilir", async () => {
  await render(<FeedCard group={review()} />);
  expect(screen.getByTestId("wide-review")).toBeTruthy();
  expect(screen.getByText("Nefesimi tuttum.")).toBeTruthy();
  expect(screen.getByText(/Dune için yazdı/)).toBeTruthy();
});

it("spoiler'lı yorum dokunana kadar gizli", async () => {
  await render(<FeedCard group={review({ hasSpoiler: true })} />);
  expect(screen.queryByText("Nefesimi tuttum.")).toBeNull();
  await fireEvent.press(screen.getByText(/[Ss]poiler/));
  expect(screen.getByText("Nefesimi tuttum.")).toBeTruthy();
});

it("kapağı ya da metni olmayan yorum küçük kartta kalır", async () => {
  const g = review({ media: { id: "m1", type: "book", title: "Kitap", posterUrl: null } as FeedItem["media"] });
  expect(isWide(g)).toBe(false);
  await render(<FeedCard group={g} />);
  expect(screen.queryByTestId("wide-review")).toBeNull();
  expect(screen.getByText("Nefesimi tuttum.")).toBeTruthy();
  expect(isWide(review({ body: null as never }))).toBe(false);
});

it("Gönder düğmesi paylaşımı seçilen sohbete yollar", async () => {
  const g = review();
  await render(<FeedCard group={g} />);
  expect(sendPostToChat).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId("send-post"));
  expect(sendPostToChat).toHaveBeenCalledWith("g1", (g as { item: FeedItem }).item);
});

it("yorum önizlemesinde ekin türü yazar; spoiler korumasında ek de gizli", async () => {
  const c = (id: string, over: object) => ({
    id,
    body: "",
    createdAt: "t",
    user: { id: "u2", username: "ali", displayName: "Ali", avatarUrl: null },
    ...over,
  });
  const comments = [c("1", { attachment: "gif" }), c("2", { attachment: "meme", body: "aynen" })] as never;
  const { rerender } = await render(
    <CommentPreviewList previews={{ total: 2, guarded: false, comments }} href="/post/1" myId="me" />,
  );
  expect(screen.getByText(/Ali GIF$/)).toBeTruthy();
  expect(screen.getByText(/Ali Anlık · aynen/)).toBeTruthy();
  await rerender(<CommentPreviewList previews={{ total: 2, guarded: true, comments }} href="/post/1" myId="me" />);
  expect(screen.queryByText(/GIF|aynen/)).toBeNull();
});
