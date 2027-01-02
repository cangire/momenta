import { fireEvent, render, screen } from "@testing-library/react-native";

import { SongPasteSheet } from "@/components/song-paste-sheet";
import { t } from "@/lib/i18n";
import { addManyToList } from "@/lib/lists";
import { matchSongs } from "@/lib/playlist";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/lists", () => ({ addManyToList: jest.fn() }));
jest.mock("@/lib/playlist", () => ({ ...jest.requireActual("@/lib/playlist"), matchSongs: jest.fn() }));
jest.mock("@/components/media-row", () => ({ MediaRow: () => null }));

it("bulunanları gösterir; zaten listede olanı eklemez, bulunamayanı yazar", async () => {
  jest.mocked(matchSongs).mockResolvedValue({ found: [{ id: "a" }, { id: "b" }], missing: ["X - Y"] } as never);
  jest.mocked(addManyToList).mockResolvedValue(undefined);
  const onClose = jest.fn();
  await render(<SongPasteSheet listId="l1" inList={new Set(["a"])} onClose={onClose} />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("songPaste.placeholder")), "A - A\nB - B\nX - Y");
  await fireEvent.press(screen.getByText(t("songPaste.find")));
  expect(await screen.findByText("X - Y")).toBeTruthy();
  await fireEvent.press(screen.getByText(t("songPaste.add", { count: 1 })));
  expect(addManyToList).toHaveBeenCalledWith("l1", ["b"]);
  expect(onClose).toHaveBeenCalledWith(true);
});

it("okunabilen satır yoksa aramadan uyarır", async () => {
  jest.mocked(matchSongs).mockClear();
  await render(<SongPasteSheet listId="l1" inList={new Set()} onClose={jest.fn()} />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("songPaste.placeholder")), "Firuze");
  await fireEvent.press(screen.getByText(t("songPaste.find")));
  expect(screen.getByText(t("songPaste.noneRead"))).toBeTruthy();
  expect(matchSongs).not.toHaveBeenCalled();
});
