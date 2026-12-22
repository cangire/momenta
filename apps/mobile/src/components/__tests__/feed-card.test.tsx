import type { FeedItem } from "@momenta/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { FeedCard, isWide } from "@/components/feed-card";
import type { FeedGroup } from "@/lib/feed-groups";

jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  useFocusEffect: jest.fn(),
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/social", () => ({ postKey: () => "k", postStats: jest.fn(), commentPreviews: jest.fn() }));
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
