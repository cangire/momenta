import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { KlipyGrid } from "@/components/klipy-grid";
import { t } from "@/lib/i18n";
import { KLIPY_SEARCH_PLACEHOLDER, klipyList } from "@/lib/klipy";

jest.mock("@/lib/klipy", () => ({
  ...jest.requireActual("@/lib/klipy"),
  klipyAvailable: true,
  klipyList: jest.fn(),
}));

const list = klipyList as jest.Mock;
const file = { url: "https://static.klipy.com/a.webp", width: 10, height: 10 };
const lastQ = () => list.mock.calls.at(-1)?.[1].q;
const topic = (id: "trend" | "lol" | "thanks") => screen.getByRole("button", { name: t(`klipy.topics.${id}`) });

beforeEach(() => {
  list.mockReset();
  list.mockResolvedValue({ items: [{ slug: "g1", title: "kedi", preview: file, full: file }], hasNext: false });
});

async function open(onPick = jest.fn(), initialQuery?: string) {
  await render(<KlipyGrid kind="gifs" customerId="c" initialQuery={initialQuery} onPick={onPick} />);
  await screen.findByLabelText("kedi");
  return onPick;
}

it("açılışta trend seçilidir", async () => {
  await open();
  expect(lastQ()).toBe("");
  expect(topic("trend")).toBeSelected();
});

it("hazır konu KLIPY'de aranır ve seçilen GIF o aramayla bildirilir", async () => {
  const onPick = await open();
  await fireEvent.press(topic("thanks"));
  await waitFor(() => expect(lastQ()).toBe("thank you"));
  expect(topic("thanks")).toBeSelected();
  expect(topic("trend")).not.toBeSelected();
  await fireEvent.press(await screen.findByLabelText("kedi"));
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ slug: "g1" }), "thank you");
});

it("yazmaya başlayınca konu kalkar, yazılan aranır", async () => {
  await open();
  await fireEvent.press(topic("lol"));
  await fireEvent.changeText(screen.getByPlaceholderText(KLIPY_SEARCH_PLACEHOLDER), "kedi ");
  expect(topic("lol")).not.toBeSelected();
  await waitFor(() => expect(lastQ()).toBe("kedi"));
});

it("içerik adıyla açılınca Trend'e basmak aramayı temizler", async () => {
  await open(jest.fn(), "Dune");
  expect(lastQ()).toBe("Dune");
  expect(topic("trend")).not.toBeSelected();
  await fireEvent.press(topic("trend"));
  await waitFor(() => expect(lastQ()).toBe(""));
  expect(screen.getByPlaceholderText(KLIPY_SEARCH_PLACEHOLDER).props.value).toBe("");
  await act(async () => {});
});
