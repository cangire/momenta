import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { TonightHero } from "@/components/tonight-hero";
import { getLibraryEntry, saveLibraryEntry } from "@/lib/library";
import type { TonightPick } from "@/lib/tonight";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("@/lib/library", () => ({ getLibraryEntry: jest.fn(), saveLibraryEntry: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));

const pick = (id: string, type = "movie") =>
  ({ id, type, title: `İçerik ${id}`, posterUrl: "https://x/a.jpg", year: 2026, shelf: "Vizyonda" }) as TonightPick;
const get = getLibraryEntry as jest.Mock;
const save = saveLibraryEntry as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  save.mockResolvedValue(undefined);
});

it("listeye ekler ve düğme durumu gösterir", async () => {
  get.mockResolvedValue(null);
  await render(<TonightHero picks={[pick("a")]} userId="u1" />);
  await fireEvent.press(screen.getByText("İzleyeceğim"));
  await waitFor(() => expect(screen.getByText("Listende")).toBeTruthy());
  expect(save).toHaveBeenCalledWith("u1", "a", { status: "planned", rating: null });
});

it("kütüphanede zaten varsa durumunu ezmez", async () => {
  get.mockResolvedValue({ status: "completed", rating: 9 });
  await render(<TonightHero picks={[pick("a")]} userId="u1" />);
  await fireEvent.press(screen.getByText("İzleyeceğim"));
  await waitFor(() => expect(screen.getByText("Listende")).toBeTruthy());
  expect(save).not.toHaveBeenCalled();
});

it("başka öner sıradakine geçer, türe uygun düğme yazar, sonda başa döner", async () => {
  await render(<TonightHero picks={[pick("a"), pick("b", "game")]} userId="u1" />);
  await fireEvent.press(screen.getByText("Başka öner"));
  expect(screen.getByText("İçerik b")).toBeTruthy();
  expect(screen.getByText("Oynayacağım")).toBeTruthy();
  await fireEvent.press(screen.getByText("Başka öner"));
  expect(screen.getByText("İçerik a")).toBeTruthy();
});
