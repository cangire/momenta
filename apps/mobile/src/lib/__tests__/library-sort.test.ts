import AsyncStorage from "@react-native-async-storage/async-storage";

import { getLibrarySort, setLibrarySort, sortLibrary } from "@/lib/library-sort";

const item = (id: string, updatedAt: string, addedAt?: string) => ({ id, updatedAt, addedAt });

describe("sortLibrary", () => {
  const items = [
    item("a", "2026-12-10", "2026-01-01"),
    item("b", "2026-12-12", "2026-11-01"),
    item("c", "2026-12-01", "2026-12-15"),
  ];

  it("son güncellenen önce", () => {
    expect(sortLibrary(items, "updated").map((i) => i.id)).toEqual(["b", "a", "c"]);
  });

  it("son eklenen önce", () => {
    expect(sortLibrary(items, "added").map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("ekleme tarihi yoksa (eski sunucu) son güncellemeye göre", () => {
    expect(sortLibrary([item("x", "2026-01-01"), item("y", "2026-02-01")], "added").map((i) => i.id)).toEqual([
      "y",
      "x",
    ]);
  });

  it("eşit zamanlarda gelen sıra korunur ve liste değiştirilmez", () => {
    const same = [item("p", "2026-01-01"), item("q", "2026-01-01")];
    expect(sortLibrary(same, "updated").map((i) => i.id)).toEqual(["p", "q"]);
    expect(same.map((i) => i.id)).toEqual(["p", "q"]);
  });
});

describe("seçimin hatırlanması", () => {
  beforeEach(() => AsyncStorage.clear());
  it("varsayılan son güncellenen; seçilen saklanır", async () => {
    expect(await getLibrarySort()).toBe("updated");
    await setLibrarySort("added");
    expect(await getLibrarySort()).toBe("added");
  });
});
