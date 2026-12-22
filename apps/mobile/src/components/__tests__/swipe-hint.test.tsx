import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { SwipeHint } from "@/components/reels/swipe-hint";

let mockReduced = false;
jest.mock("react-native-reanimated", () => ({ useReducedMotion: () => mockReduced }));

afterEach(() => jest.restoreAllMocks());

it.each([
  [false, 1],
  [true, 0],
])("hareketi azalt %s ise döngü sayısı %i", async (reduced, times) => {
  mockReduced = reduced;
  const loop = jest.spyOn(Animated, "loop").mockReturnValue({ start() {}, stop() {}, reset() {} });
  await render(<SwipeHint style={{}} />);
  expect(loop).toHaveBeenCalledTimes(times);
  expect(screen.getAllByText(/./).length).toBeGreaterThan(0);
});
