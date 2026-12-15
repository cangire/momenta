import { render, screen } from "@testing-library/react-native";

import { ForYouPicks } from "@/components/for-you-picks";

const mockAuth = { profile: { hidden_types: [] as string[] } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/lib/suggestions", () => ({
  getSuggestions: jest.fn(async () => [
    { id: "1", type: "anime", title: "Frieren", reason: "", posterUrl: null },
    { id: "2", type: "manga", title: "Berserk", reason: "", posterUrl: null },
    { id: "3", type: "movie", title: "Dune", reason: "", posterUrl: null },
  ]),
}));

it("kapatılan türler, liste yeniden yüklenmeden hemen gizlenir", async () => {
  const view = await render(<ForYouPicks />);
  expect((await screen.findAllByText("Frieren")).length).toBeGreaterThan(0);
  expect(screen.getAllByText("Berserk").length).toBeGreaterThan(0);

  // Ayarlar → İlgilendiğim türler'den anime ve manga kapatıldı (profil güncellendi).
  mockAuth.profile = { hidden_types: ["anime", "manga"] };
  await view.rerender(<ForYouPicks />);
  expect(screen.queryAllByText("Frieren")).toHaveLength(0);
  expect(screen.queryAllByText("Berserk")).toHaveLength(0);
  expect(screen.getAllByText("Dune").length).toBeGreaterThan(0);
});
