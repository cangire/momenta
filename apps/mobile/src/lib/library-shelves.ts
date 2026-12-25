import {
  type LibraryItem,
  type LibrarySection,
  LIBRARY_SECTION_ORDER,
  librarySectionOf,
  type MediaType,
} from "@momenta/shared";

import { t } from "@/lib/i18n";
import { librarySectionLabels } from "@/lib/labels";

/** İstek listesi tek rafta karışık duruyordu: ne yapılacağına göre dörde bölünür. */
export type WantShelf = "want_play" | "want_watch" | "want_read" | "want_listen";
export type LibraryShelf = Exclude<LibrarySection, "wishlist"> | WantShelf;

export const WANT_SHELVES: WantShelf[] = ["want_play", "want_watch", "want_read", "want_listen"];

const WANT_BY_TYPE: Record<MediaType, WantShelf> = {
  game: "want_play",
  movie: "want_watch",
  tv: "want_watch",
  anime: "want_watch",
  youtube: "want_watch",
  book: "want_read",
  manga: "want_read",
  novel: "want_read",
  comic: "want_read",
  article: "want_read",
  music: "want_listen",
  podcast: "want_listen",
  audiobook: "want_listen",
};

/** Kütüphane ekranındaki raf sırası: istek listesinin yerinde onun dört parçası. */
export const LIBRARY_SHELF_ORDER: LibraryShelf[] = LIBRARY_SECTION_ORDER.flatMap((s): LibraryShelf[] =>
  s === "wishlist" ? WANT_SHELVES : [s],
);

export function libraryShelfOf(item: Pick<LibraryItem, "status" | "owned" | "media">): LibraryShelf {
  const section = librarySectionOf(item);
  return section === "wishlist" ? WANT_BY_TYPE[item.media.type] : section;
}

const isWant = (shelf: LibraryShelf): shelf is WantShelf => shelf.startsWith("want_");

export const shelfTitle = (shelf: LibraryShelf) =>
  isWant(shelf) ? t(`library.short.${shelf}`) : librarySectionLabels()[shelf];

/** Durum penceresindeki kısa ad. */
export const shelfShort = (shelf: LibraryShelf) => t(`library.short.${shelf}`);
