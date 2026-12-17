import type { LibraryItem } from "@momenta/shared";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ContinueShelf } from "@/components/continue-shelf";
import { listInProgress } from "@/lib/library";

jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(cb, [cb]);
  },
}));
jest.mock("@/lib/library", () => ({ listInProgress: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
let mockHidden = new Set<string>();
jest.mock("@/lib/content-types", () => ({ useHiddenTypes: () => mockHidden }));
jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: jest.fn(), menu: null }) }));
// Kart: başlık ve ilerleme; "+" ilerletir, "bitir" son bölümü işaretler (asıl kart kütüphane testlerinde).
jest.mock("@/components/library-poster", () => ({
  LibraryPoster: ({
    item,
    onProgress,
  }: {
    item: LibraryItem;
    onProgress: (i: LibraryItem, p: { season: number; episode: number }, done?: boolean) => void;
  }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable: P, Text: T, View: V } = require("react-native");
    return (
      <V>
        <T>{item.media.title}</T>
        <T>{item.progress ? `S${item.progress.season}B${item.progress.episode}` : "-"}</T>
        <P onPress={() => onProgress(item, { season: 1, episode: (item.progress?.episode ?? 0) + 1 })}>
          <T>{`+ ${item.media.title}`}</T>
        </P>
        <P onPress={() => onProgress(item, { season: 1, episode: 10 }, true)}>
          <T>{`bitir ${item.media.title}`}</T>
        </P>
      </V>
    );
  },
}));

const mockList = listInProgress as jest.Mock;
const item = (id: string, title: string, type = "tv", episode = 1): LibraryItem =>
  ({
    status: "in_progress",
    progress: { season: 1, episode },
    media: { id, type, title, posterUrl: null },
  }) as unknown as LibraryItem;

beforeEach(() => {
  mockHidden = new Set();
  mockList.mockReset();
});

it("devam edenleri en son güncellenen sırayla gösterir (10'a kadar)", async () => {
  mockList.mockResolvedValue([item("a", "Gibi"), item("b", "Blade Runner 2099")]);
  await render(<ContinueShelf userId="u1" />);
  expect(await screen.findByText("Gibi")).toBeTruthy();
  expect(screen.getByText("Blade Runner 2099")).toBeTruthy();
  expect(screen.getByTestId("continue-shelf")).toBeTruthy();
  expect(mockList).toHaveBeenCalledWith("u1", 20);
});

it("devam eden yoksa raf hiç görünmez", async () => {
  mockList.mockResolvedValue([]);
  await render(<ContinueShelf userId="u1" />);
  await act(async () => {});
  expect(screen.queryByTestId("continue-shelf")).toBeNull();
});

it("kapatılan türler rafta görünmez", async () => {
  mockHidden = new Set(["anime"]);
  mockList.mockResolvedValue([item("a", "Gibi"), item("n", "Naruto", "anime")]);
  await render(<ContinueShelf userId="u1" />);
  expect(await screen.findByText("Gibi")).toBeTruthy();
  expect(screen.queryByText("Naruto")).toBeNull();
});

it("+ ilerlemeyi yerinde günceller; bitirilen içerik raftan düşer", async () => {
  mockList.mockResolvedValue([item("a", "Gibi", "tv", 3), item("b", "Peep Show")]);
  await render(<ContinueShelf userId="u1" />);
  await screen.findByText("Gibi");
  await act(async () => fireEvent.press(screen.getByText("+ Gibi")));
  expect(screen.getByText("S1B4")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText("bitir Gibi")));
  expect(screen.queryByText("Gibi")).toBeNull();
  expect(screen.getByText("Peep Show")).toBeTruthy();
});

it("bölüm düğmesi olmayanlar (oyun, müzik, film) rafa girmez; en çok 10 kart", async () => {
  mockList.mockResolvedValue([
    item("g", "Dota 2", "game"),
    item("a", "Gibi"),
    item("m", "Bir Albüm", "music"),
    item("f", "Dune", "movie"),
    item("k", "Berserk", "manga"),
    ...Array.from({ length: 12 }, (_, i) => item(`t${i}`, `Dizi ${i}`)),
  ]);
  await render(<ContinueShelf userId="u1" />);
  expect(await screen.findByText("Gibi")).toBeTruthy();
  expect(screen.getByText("Berserk")).toBeTruthy();
  expect(screen.queryByText("Dota 2")).toBeNull();
  expect(screen.queryByText("Bir Albüm")).toBeNull();
  expect(screen.queryByText("Dune")).toBeNull();
  expect(screen.queryByText("Dizi 8")).toBeNull();
});
