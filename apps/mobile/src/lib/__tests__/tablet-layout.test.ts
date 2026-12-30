import { libraryGrid } from "@/lib/library-grid";
import { hasSideTabs } from "@/lib/wide-web";

it("geniş iPad'de sol menü, dar bölünmüş pencerede ve yatay telefonda alt sekmeler", () => {
  expect(hasSideTabs("ios", true, 1180)).toBe(true);
  expect(hasSideTabs("ios", true, 480)).toBe(false);
  expect(hasSideTabs("ios", false, 932)).toBe(false);
  expect(hasSideTabs("android", false, 960)).toBe(false);
  expect(hasSideTabs("web", false, 1024)).toBe(true);
});

it.each([[320, 3], [390, 3], [820, 5], [1180 - 220, 6], [1366 - 220, 7]])(
  "%i puan genişlikte %i sütun panelden taşmaz",
  (width, expected) => {
    const { cell, columns } = libraryGrid(width, 10);
    expect(columns).toBe(expected);
    expect(cell * columns + (columns - 1) * 10 + 40).toBeLessThanOrEqual(width);
  },
);
