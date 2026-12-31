import { act, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { DenizCat } from "@/components/deniz-cat";
import { DENIZ_GESTURES, EVERY_MS, FIRST_MS, MOVES } from "@/lib/deniz-gesture";
import { useReducedMotion } from "@/lib/reduced-motion";

jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: jest.fn(() => false) }));

const id = (testID: string) => screen.queryByTestId(testID, { includeHiddenElements: true });
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  // Zamana bağlı ilerleyen sade bir canlandırma: jest bitince sıradaki beklenir.
  jest.spyOn(Animated, "timing").mockImplementation((_, config) => {
    let timer: ReturnType<typeof setTimeout>;
    return {
      start: (done?: (result: { finished: boolean }) => void) =>
        void (timer = setTimeout(() => done?.({ finished: true }), config.duration)),
      stop: () => clearTimeout(timer),
      reset: () => {},
    } as unknown as Animated.CompositeAnimation;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("jestler arada bir ve sırayla oynar, aralarında sakin oturur", async () => {
  await render(<DenizCat size={84} gestures={DENIZ_GESTURES} />);
  expect(id("deniz-lick")).toBeNull();
  await pass(FIRST_MS);
  expect(id("deniz-lick")).toBeTruthy();
  await pass(3200);
  expect(id("deniz-lick")).toBeNull();
  await pass(EVERY_MS - 1);
  expect(id("deniz-push")).toBeNull();
  await pass(1);
  expect(id("deniz-push")).toBeTruthy();
  expect(id("deniz-popcorn")).toBeTruthy();
});

it("uyurken, hareket azaltıldığında ve jest istenmediğinde oynamaz", async () => {
  const quiet = async (ui: React.ReactElement) => {
    const view = await render(ui);
    await pass(FIRST_MS + 100);
    expect(id("deniz-lick")).toBeNull();
    await view.unmount();
  };
  await quiet(<DenizCat size={84} mood="sleep" gestures={DENIZ_GESTURES} />);
  await quiet(<DenizCat size={84} />);
  jest.mocked(useReducedMotion).mockReturnValue(true);
  await quiet(<DenizCat size={84} gestures={DENIZ_GESTURES} />);
});

it("hareket çizelgeleri düzgün: anlar 0'dan 1'e artar, her ana bir değer düşer", () => {
  for (const { paw, head } of Object.values(MOVES))
    for (const [at, value] of [paw, head]) {
      expect(value).toHaveLength(at.length);
      expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
      expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    }
});
