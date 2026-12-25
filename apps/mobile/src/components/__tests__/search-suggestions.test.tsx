import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { SearchSuggestions } from "@/components/search-suggestions";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/use-debounced", () => ({ useDebounced: <T,>(v: T) => v }));
jest.mock("@/lib/content-types", () => ({ useHiddenTypes: () => new Set(["podcast"]) }));

const row = (id: string, title: string, type = "movie") => ({
  id,
  type,
  title,
  original_title: null,
  year: 2001,
  poster_url: null,
});
beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
  mockDb.respond("rpc:suggest_media", {
    data: [
      row("1", "Yüzüklerin Efendisi: İki Kule"),
      row("2", "Yüzüklerin Efendisi: Kralın Dönüşü"),
      row("3", "Yüzük Sohbetleri", "podcast"),
    ],
  });
});

it("tamamlamaya dokununca sayfa açılmaz, arama o ifadeyle yapılır", async () => {
  const onComplete = jest.fn();
  await render(<SearchSuggestions query="yüzük" visible onPick={jest.fn()} onComplete={onComplete} />);
  await fireEvent.press(await screen.findByText("Yüzüklerin Efendisi"));
  expect(onComplete).toHaveBeenLastCalledWith("Yüzüklerin Efendisi");
  await fireEvent.press(screen.getByText(t("search.allFor", { query: "yüzük" })));
  expect(onComplete).toHaveBeenLastCalledWith("yüzük");
  expect(router.push).not.toHaveBeenCalled();
});

it("esere dokununca sayfası açılır; kapatılan türler önerilmez", async () => {
  await render(<SearchSuggestions query="yüzük" visible onPick={jest.fn()} onComplete={jest.fn()} />);
  await fireEvent.press(await screen.findByText("Yüzüklerin Efendisi: İki Kule"));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/media/[id]", params: { id: "1" } });
  expect(screen.queryByText("Yüzük Sohbetleri")).toBeNull();
});

it("web'de panele basmak kutunun odağını almaz (yoksa panel tıklamadan önce kapanır)", async () => {
  await render(<SearchSuggestions query="yüzük" visible onPick={jest.fn()} onComplete={jest.fn()} />);
  const preventDefault = jest.fn();
  await fireEvent(await screen.findByText("Yüzüklerin Efendisi"), "mouseDown", { preventDefault });
  expect(preventDefault).toHaveBeenCalled();
});
