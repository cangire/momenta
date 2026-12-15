import { isWideWeb, WIDE_MIN_WIDTH } from "@/lib/wide-web";

it("bilgisayar düzeni yalnızca web'de ve geniş pencerede", () => {
  expect(isWideWeb("web", WIDE_MIN_WIDTH)).toBe(true);
  expect(isWideWeb("web", 1440)).toBe(true);
  expect(isWideWeb("web", WIDE_MIN_WIDTH - 1)).toBe(false);
  expect(isWideWeb("web", 390)).toBe(false);
  // Telefonda / tablette (yatay iPad dahil) hiçbir zaman.
  expect(isWideWeb("ios", 1366)).toBe(false);
  expect(isWideWeb("android", 1200)).toBe(false);
});
