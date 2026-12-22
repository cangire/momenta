import { fireEvent, render, screen } from "@testing-library/react-native";

import { MediaSearchSheet } from "@/components/media-link-picker";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));

const hit = (id: string, type: string) => ({ id, type, title: `${type} ${id}`, posterUrl: null, year: null });
beforeEach(() => mockDb.reset());

it("tür verilince yalnızca o türler istenir; eski sunucu fazlasını dönse de gösterilmez", async () => {
  mockDb.respond("fn:search", { data: { results: [hit("1", "movie"), hit("2", "game")] } });
  await render(<MediaSearchSheet types={["movie"]} onClose={jest.fn()} onPick={jest.fn()} />);
  await fireEvent.changeText(screen.getByPlaceholderText(mediaTypeLabels().movie), "dune");
  expect(await screen.findByText("movie 1")).toBeTruthy();
  expect(screen.queryByText("game 2")).toBeNull();
  expect(mockDb.call("fn:search").first("invoke")).toEqual({ body: { query: "dune", types: ["movie"] } });
});

it("tür verilmezse hepsi aranır", async () => {
  mockDb.respond("fn:search", { data: { results: [hit("2", "game")] } });
  await render(<MediaSearchSheet onClose={jest.fn()} onPick={jest.fn()} />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("mediaLink.searchPlaceholder")), "dune");
  expect(await screen.findByText("game 2")).toBeTruthy();
  expect(mockDb.call("fn:search").first("invoke")).toEqual({ body: { query: "dune" } });
});

it("film seçiliyken anime filmi görünür, anime dizisi görünmez", async () => {
  mockDb.respond("fn:search", { data: { results: [{ ...hit("1", "anime"), animeFilm: true }, hit("2", "anime")] } });
  await render(<MediaSearchSheet types={["movie"]} onClose={jest.fn()} onPick={jest.fn()} />);
  await fireEvent.changeText(screen.getByPlaceholderText(mediaTypeLabels().movie), "ruh");
  expect(await screen.findByText("anime 1")).toBeTruthy();
  expect(screen.queryByText("anime 2")).toBeNull();
});
