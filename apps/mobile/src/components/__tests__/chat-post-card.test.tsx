import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { ChatPostCard } from "@/components/group-chat/post-card";
import { getChatPost } from "@/lib/chat-posts";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/chat-posts", () => ({
  getChatPost: jest.fn(),
  chatPostHref: () => ({ pathname: "/post/[id]", params: { id: "p1" } }),
}));
jest.mock("@/components/meme-view", () => ({ MemeView: () => null }));

const load = getChatPost as jest.Mock;
const post = {
  type: "review",
  id: "r1",
  user: { id: "u1", username: "elif", displayName: "Elif", avatarUrl: null },
  media: { id: "m1", type: "movie", title: "Dune", posterUrl: null },
  status: null,
  rating: 9,
  title: null,
  body: "Nefesimi tuttum.",
  hasSpoiler: false,
  imageUrl: null,
  meme: null,
};
const ref = { type: "review" as const, id: "r1" };

beforeEach(() => jest.clearAllMocks());

it("paylaşanı, içeriği ve metni gösterir; dokununca paylaşım açılır", async () => {
  load.mockResolvedValue(post);
  await render(<ChatPostCard post={ref} />);
  expect(await screen.findByText("Elif")).toBeTruthy();
  expect(screen.getByText("Dune")).toBeTruthy();
  expect(screen.getByText("Nefesimi tuttum.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("chat-post-card"));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/post/[id]", params: { id: "p1" } });
});

it("spoiler'lı metin dokunana kadar gizli", async () => {
  load.mockResolvedValue({ ...post, hasSpoiler: true });
  await render(<ChatPostCard post={ref} />);
  await screen.findByText("Elif");
  expect(screen.queryByText("Nefesimi tuttum.")).toBeNull();
  await fireEvent.press(screen.getByText(/Spoiler/));
  expect(screen.getByText("Nefesimi tuttum.")).toBeTruthy();
});

it("silinmiş ya da kapalı paylaşım açılmaz", async () => {
  load.mockResolvedValue(null);
  await render(<ChatPostCard post={ref} />);
  expect(await screen.findByText(/silinmiş ya da sana açık değil/)).toBeTruthy();
});

it("yüklenemezse dokununca yeniden dener", async () => {
  load.mockRejectedValueOnce(new Error("ağ")).mockResolvedValueOnce(post);
  await render(<ChatPostCard post={ref} />);
  await fireEvent.press(await screen.findByText(/Yüklenemedi/));
  expect(await screen.findByText("Dune")).toBeTruthy();
});
