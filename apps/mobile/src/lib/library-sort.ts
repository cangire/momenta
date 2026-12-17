import AsyncStorage from "@react-native-async-storage/async-storage";
import type { LibraryItem } from "@momenta/shared";

/**
 * Kütüphane sıralaması: "updated" (son güncellenen; ekleme, durum ya da puan değişince öne gelir, bölüm ilerlemesi
 * sırayı değiştirmez) ya da "added" (son eklenen). Seçim cihazda hatırlanır.
 */
export type LibrarySort = "updated" | "added";
const KEY = "momenta.librarySort";

export function sortLibrary<T extends Pick<LibraryItem, "updatedAt" | "addedAt">>(items: T[], sort: LibrarySort): T[] {
  const at = (i: T) => (sort === "added" ? (i.addedAt ?? i.updatedAt) : i.updatedAt);
  // Kararlı sıralama: aynı zamandakiler geldiği sırada kalır.
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => at(b.item).localeCompare(at(a.item)) || a.index - b.index)
    .map((x) => x.item);
}

export async function getLibrarySort(): Promise<LibrarySort> {
  const v = await AsyncStorage.getItem(KEY).catch(() => null);
  return v === "added" ? "added" : "updated";
}

export async function setLibrarySort(sort: LibrarySort) {
  await AsyncStorage.setItem(KEY, sort).catch(() => {});
}
