import { headerSpace } from "@/constants/layout";

it("içerik başlığın altında kalmaz (Dynamic Island'lı iPhone: başlık 116'da biter)", () => {
  expect(headerSpace(62)).toBe(128);
  expect(headerSpace(59)).toBeGreaterThan(59 + 54);
});

it("çentiksiz ekranda ve web'de eski boşluk", () => {
  expect(headerSpace(20)).toBe(100);
  expect(headerSpace(0)).toBe(100);
});
