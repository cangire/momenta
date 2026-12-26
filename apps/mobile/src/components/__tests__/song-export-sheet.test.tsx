import type { ListEntry } from "@momenta/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking, Share } from "react-native";

import { SongExportSheet } from "@/components/song-export-sheet";
import { t } from "@/lib/i18n";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const entries = [
  { media: { id: "s", type: "music", title: "AC & DC", originalTitle: "Duman" }, musicKind: "track" },
  { media: { id: "f", type: "movie", title: "Dune", originalTitle: null } },
] as unknown as ListEntry[];

it("şarkıyı seçilen uygulamanın aramasında açar, listeyi metin olarak paylaşır", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  await render(<SongExportSheet entries={entries} onClose={jest.fn()} />);
  expect(screen.queryByText("Dune")).toBeNull();
  expect(screen.getByText(t("songExport.skipped", { count: 1 }))).toBeTruthy();
  await fireEvent.press(screen.getByText("Spotify"));
  await fireEvent.press(screen.getByText("YouTube Music"));
  expect(open.mock.calls.map(([u]) => u)).toEqual([
    "https://open.spotify.com/search/Duman%20AC%20%26%20DC",
    "https://music.youtube.com/search?q=Duman%20AC%20%26%20DC",
  ]);
  await fireEvent.press(screen.getByText(t("songExport.copy")));
  expect(share).toHaveBeenCalledWith({ message: "Duman - AC & DC" });
});
