import { bandFromBirthYear, parseBirthYear } from "@/lib/age";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const now = new Date("2026-12-20T12:00:00Z");

it.each([
  ["2001", 2001],
  [" 1990 ", 1990],
  ["1900", 1900],
  ["2026", 2026],
])("geçerli yıl: %s", (input, year) => {
  expect(parseBirthYear(input, now)).toBe(year);
});

it.each(["", "18", "199", "20011", "1899", "2027", "abcd", "20a1"])("geçersiz yıl: '%s'", (input) => {
  expect(parseBirthYear(input, now)).toBeNull();
});

it("13 yaş sınırı yıl farkına göre", () => {
  expect(bandFromBirthYear(2013, now)).toBe("13+");
  expect(bandFromBirthYear(2014, now)).toBe("under13");
});
