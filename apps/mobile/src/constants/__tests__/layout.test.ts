import { Platform } from "react-native";

import { headerSpace } from "@/constants/layout";

it("içerik başlığın altında kalmaz (iOS ve Android)", () => {
  expect(headerSpace(62)).toBe(Platform.OS === "android" ? 130 : 128);
  expect(headerSpace(59)).toBeGreaterThan(59 + (Platform.OS === "android" ? 56 : 54));
});

it("çentiksiz ekranda ve web'de eski boşluk", () => {
  expect(headerSpace(20)).toBe(100);
  expect(headerSpace(0)).toBe(100);
});
