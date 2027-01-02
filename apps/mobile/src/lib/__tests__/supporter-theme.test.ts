import { getThemeChoice, resolveTheme, seasonOf } from "@/lib/supporter-theme";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));

const at = (month: number, day: number) => seasonOf(new Date(2026, month - 1, day, 12));

it("mevsim tarihe göre, yılbaşı 20 Aralık - 5 Ocak", () => {
  expect([at(12, 19), at(12, 20), at(1, 5), at(1, 6), at(2, 28)]).toEqual([
    "winter",
    "newyear",
    "newyear",
    "winter",
    "winter",
  ]);
  expect([at(3, 1), at(5, 31), at(6, 1), at(8, 31), at(9, 1), at(11, 30)]).toEqual([
    "spring",
    "spring",
    "summer",
    "summer",
    "autumn",
    "autumn",
  ]);
});

it("seçilen mevsim tarihten bağımsız, kapalıysa tema yok", () => {
  const july = new Date(2026, 6, 1);
  expect(resolveTheme("winter", july)).toBe("winter");
  expect(resolveTheme("auto", july)).toBe("summer");
  expect(resolveTheme("off", july)).toBeNull();
});

it("sütun sunucuda yoksa tema gösterilmez", async () => {
  mockDb.respond("from:profiles", { error: { message: "yok" } });
  expect(await getThemeChoice("u")).toBeNull();
});
