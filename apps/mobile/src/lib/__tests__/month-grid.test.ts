import { finishedByDay, type FinishedItem } from "@/lib/finished";
import { isoDay, localDayOf, monthGrid } from "@/lib/month-grid";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

it("Aralık 2026 salıdan başlar, 31 gün, haftalar 7 hücre", () => {
  const grid = monthGrid(2026, 11);
  expect(grid[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
  expect(grid.every((w) => w.length === 7)).toBe(true);
  expect(grid.flat().filter(Boolean)).toHaveLength(31);
});

it("günü yerel saatle yazar", () => {
  expect(isoDay(2026, 0, 5)).toBe("2026-01-05");
  expect(localDayOf(new Date(2026, 11, 22, 23, 59))).toBe("2026-12-22");
});

it("bitirilenleri güne göre gruplar, kapağı olan öne gelir", () => {
  const f = (id: string, day: string, posterUrl: string | null) => ({ id, day, posterUrl }) as FinishedItem;
  const map = finishedByDay([f("a", "2026-12-01", null), f("b", "2026-12-01", "x"), f("c", "2026-12-02", "y")]);
  expect(map.get("2026-12-01")?.map((i) => i.id)).toEqual(["b", "a"]);
  expect(map.get("2026-12-02")).toHaveLength(1);
});
