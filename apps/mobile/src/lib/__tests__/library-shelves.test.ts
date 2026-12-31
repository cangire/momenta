import { MEDIA_TYPES, type LibraryItem, type MediaType } from "@momenta/shared";

import { LIBRARY_SHELF_ORDER, libraryShelfOf, shelfShort, shelfTitle, WANT_SHELVES } from "@/lib/library-shelves";

const item = (type: MediaType, status: string, owned = false) =>
  ({ status, owned, media: { type } }) as unknown as LibraryItem;

it("istek listesi ne yapılacağına göre bölünür", () => {
  expect(libraryShelfOf(item("game", "planned"))).toBe("want_play");
  expect(libraryShelfOf(item("anime", "planned"))).toBe("want_watch");
  expect(libraryShelfOf(item("article", "planned"))).toBe("want_read");
  expect(libraryShelfOf(item("audiobook", "planned"))).toBe("want_listen");
  for (const type of MEDIA_TYPES) expect(WANT_SHELVES).toContain(libraryShelfOf(item(type, "planned")));
});

it("sahip olunan ve başlanmış içerikler eski raflarında kalır", () => {
  expect(libraryShelfOf(item("game", "planned", true))).toBe("backlog");
  expect(libraryShelfOf(item("game", "in_progress"))).toBe("playing");
  expect(libraryShelfOf(item("movie", "completed"))).toBe("completed");
});

it("dört raf istek listesinin yerinde durur ve her rafın adı var", () => {
  const at = LIBRARY_SHELF_ORDER.indexOf("backlog");
  expect(LIBRARY_SHELF_ORDER.slice(at + 1, at + 6)).toEqual([...WANT_SHELVES, "completed"]);
  expect(LIBRARY_SHELF_ORDER).not.toContain("wishlist");
  for (const s of LIBRARY_SHELF_ORDER) {
    expect(shelfTitle(s)).toBeTruthy();
    expect(shelfShort(s)).toBeTruthy();
  }
});
