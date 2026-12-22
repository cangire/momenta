import type { SearchResult } from "@momenta/shared";

import { bigPoster } from "@/lib/big-poster";
import { tonightPicks } from "@/lib/tonight";

const item = (id: string, type = "movie", posterUrl: string | null = `https://x/${id}.jpg`) =>
  ({ id, type, title: id, posterUrl, year: 2026, genres: [], originalTitle: null }) as SearchResult;
const none = new Set<string>();
const day = new Date(2026, 11, 22);
const ids = (l: { id: string }[]) => l.map((i) => i.id).sort();

it("rafları karıştırır; kapaksız, uygun olmayan ve kapatılan türleri almaz, tekrar etmez", () => {
  const picks = tonightPicks(
    [
      { title: "Filmler", items: [item("a"), item("b", "movie", null), item("c")] },
      { title: "Oyunlar", items: [item("g", "game"), item("a")] },
      { title: "Müzik", items: [item("m", "music")] },
      { title: "Anime", items: [item("n", "anime")] },
    ],
    new Set(["anime"]),
    day,
  );
  expect(ids(picks)).toEqual(["a", "c", "g"]);
  expect(picks.find((p) => p.id === "g")?.shelf).toBe("Oyunlar");
});

it("aynı gün aynı içerikle, ertesi gün sıradakiyle başlar", () => {
  const shelves = [{ title: "Filmler", items: [item("a"), item("b"), item("c")] }];
  const today = tonightPicks(shelves, none, day);
  expect(tonightPicks(shelves, none, new Date(2026, 11, 22, 23))).toEqual(today);
  expect(tonightPicks(shelves, none, new Date(2026, 11, 23))[0].id).toBe(today[1].id);
});

it("aday yoksa boş döner", () => {
  expect(tonightPicks([], none, day)).toEqual([]);
});

it("bilinen kaynaklarda büyük kapağı ister, diğer adreslere dokunmaz", () => {
  expect(bigPoster("https://image.tmdb.org/t/p/w342/a.jpg")).toBe("https://image.tmdb.org/t/p/w780/a.jpg");
  expect(bigPoster("https://images.igdb.com/igdb/image/upload/t_cover_big/a.jpg")).toBe(
    "https://images.igdb.com/igdb/image/upload/t_720p/a.jpg",
  );
  expect(bigPoster("https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/a.jpg")).toContain("/cover/large/");
  expect(bigPoster("https://covers.openlibrary.org/b/id/1-L.jpg")).toBe("https://covers.openlibrary.org/b/id/1-L.jpg");
});
