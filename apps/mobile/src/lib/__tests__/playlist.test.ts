import type { ListEntry } from "@momenta/shared";

import { isPlaylist, matchSongs, parseSongs, songCount, songsAsText } from "@/lib/playlist";

const mockInvoke = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => mockInvoke(...a) } },
}));
beforeEach(() => mockInvoke.mockReset());

it("satırları okur: numara atılır, tire türleri ve yinelenenler tanınır, okunamayan ayrılır", () => {
  const { songs, unread } = parseSongs(
    "1. Duman - Bal\n\n2) Sezen Aksu – Firuze\nduman - bal\nFiruze\nJay-Z - 99 Problems",
  );
  expect(songs.map((s) => [s.artist, s.title])).toEqual([
    ["Duman", "Bal"],
    ["Sezen Aksu", "Firuze"],
    ["Jay-Z", "99 Problems"],
  ]);
  expect(unread).toEqual(["Firuze"]);
});

it("bulunamayan satırı ters sırayla yeniden arar, yine yoksa bildirir", async () => {
  mockInvoke
    .mockResolvedValueOnce({ data: { tracks: [{ id: "a" }, null, null] }, error: null })
    .mockResolvedValueOnce({ data: { tracks: [{ id: "b" }, null] }, error: null });
  const progress = jest.fn();
  const r = await matchSongs(parseSongs("Duman - Bal\nFiruze - Sezen Aksu\nX - Y").songs, progress);
  expect(mockInvoke.mock.calls[1][1].body.tracks[0]).toEqual({ artist: "Sezen Aksu", title: "Firuze" });
  expect(r.found.map((m) => m.id)).toEqual(["a", "b"]);
  expect(r.missing).toEqual(["X - Y"]);
  expect(progress).toHaveBeenLastCalledWith(3);
});

it("sunucu hatası bulunamadı gibi gösterilmez", async () => {
  mockInvoke.mockResolvedValue({ data: null, error: new Error("500") });
  await expect(matchSongs(parseSongs("A - B").songs, jest.fn())).rejects.toThrow("500");
});

const entry = (type: string, title: string, artist: string | null, musicKind?: string) =>
  ({
    media: { id: title, type, title, originalTitle: artist },
    position: 0,
    note: null,
    musicKind,
  }) as unknown as ListEntry;

it("dışa aktarma yalnızca şarkıları, sanatçısıyla yazar", () => {
  const list = [entry("music", "Bal", "Duman", "track"), entry("music", "Belki", "Duman", "album")];
  expect(songsAsText(list)).toBe("Duman - Bal");
  expect(songCount(list)).toBe(1);
  expect(isPlaylist(list)).toBe(true);
  expect(isPlaylist([...list, entry("movie", "Dune", null)])).toBe(false);
  expect(isPlaylist([])).toBe(false);
});
