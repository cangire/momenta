import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Text } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";

function Probe() {
  return <Text>{useReducedMotion() ? "sakin" : "hareketli"}</Text>;
}

it("telefonun ayarını okur ve değişince günceller", async () => {
  let change: (v: boolean) => void = () => {};
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((_e: string, f: (v: boolean) => void) => {
    change = f;
    return { remove() {} };
  }) as unknown as typeof AccessibilityInfo.addEventListener);
  await render(<Probe />);
  await act(async () => {});
  expect(screen.getByText("sakin")).toBeTruthy();
  await act(async () => change(false));
  expect(screen.getByText("hareketli")).toBeTruthy();
});
