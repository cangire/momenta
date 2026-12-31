import type { LibraryItem, MediaType } from "@momenta/shared";

import { yearPicks } from "@/lib/year-picks";

const item = (id: string, type: MediaType, at: string, more: Partial<LibraryItem> = {}, year = 2024) =>
  ({
    status: "completed",
    rating: null,
    playtimeMinutes: null,
    updatedAt: at,
    media: { id, type, title: id, year },
    ...more,
  }) as LibraryItem;
const id = (i: LibraryItem | null) => i?.media.id ?? null;

it("türe göre: en yüksek puanlı, puansızda en son; çok bitirilen tür önce", () => {
  const p = yearPicks(
    [
      item("oyun", "game", "2026-05-01T00:00:00Z"),
      item("eski", "game", "2026-01-01T00:00:00Z"),
      item("iyi", "movie", "2026-02-01T00:00:00Z", { rating: 9 }),
    ],
    2026,
  );
  expect(p.byType.map((b) => [b.type, id(b.item), b.rated])).toEqual([
    ["game", "oyun", false],
    ["movie", "iyi", true],
  ]);
});

it("aylar UTC'ye göre; ayın en iyisi, boş ay null", () => {
  const p = yearPicks(
    [
      item("a", "movie", "2026-01-31T23:30:00Z", { rating: 6 }),
      item("b", "movie", "2026-01-02T00:00:00Z", { rating: 8 }),
      item("c", "movie", "2026-12-31T23:59:00Z"),
    ],
    2026,
  );
  expect(p.months.map(id)).toEqual(["b", ...new Array(10).fill(null), "c"]);
});

it("yıldan kalanlar eşiği geçmezse yok", () => {
  const none = yearPicks([item("a", "game", "2026-01-01T00:00:00Z", { rating: 6, playtimeMinutes: 599 }, 2007)], 2026);
  expect([none.oldest, none.mostPlayed, none.letdown]).toEqual([null, null, null]);
  const some = yearPicks(
    [
      item("a", "game", "2026-01-01T00:00:00Z", { rating: 5, playtimeMinutes: 600 }, 2006),
      item("b", "game", "2026-01-01T00:00:00Z", { rating: 2, playtimeMinutes: 900 }, 1994),
      item("film", "movie", "2026-01-01T00:00:00Z", { playtimeMinutes: 9000 }),
    ],
    2026,
  );
  expect([some.oldest, some.mostPlayed, some.letdown].map(id)).toEqual(["b", "b", "b"]);
});
