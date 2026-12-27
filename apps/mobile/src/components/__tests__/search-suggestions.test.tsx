import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { SearchSuggestions } from "@/components/search-suggestions";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/use-debounced", () => ({ useDebounced: <T,>(v: T) => v }));

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
  mockDb.respond("rpc:suggest_media", {
    data: [{ id: "1", type: "movie", title: "Dune", original_title: null, year: 2021, poster_url: null }],
  });
});

it("öneriye dokununca eserin sayfası açılır", async () => {
  const onPick = jest.fn();
  await render(<SearchSuggestions query="dune" visible onPick={onPick} />);
  await fireEvent.press(await screen.findByText("Dune"));
  expect(onPick).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith({ pathname: "/media/[id]", params: { id: "1" } });
});

it("web'de panele basmak kutunun odağını almaz (yoksa panel tıklamadan önce kapanır)", async () => {
  await render(<SearchSuggestions query="dune" visible onPick={jest.fn()} />);
  const preventDefault = jest.fn();
  await fireEvent(await screen.findByText("Dune"), "mouseDown", { preventDefault });
  expect(preventDefault).toHaveBeenCalled();
});
