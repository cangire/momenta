import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { ARMS, OTHER_ARM } from "@/components/momo-arm";
import { MomoCat } from "@/components/momo-cat";
import { LENGTH, MOMO_GESTURES } from "@/lib/momo-gesture";
import { at, BALL, GRAB, HELD, POKE, RADIUS, SLIP, THREAD, YARN_LOOK, YARN_SECONDS } from "@/lib/momo-yarn";

const value = ([when, out]: readonly number[][], t: number) => out[when.findIndex((w) => w >= t - 1e-9)];
const x = (second: number) => value(BALL.x, at(second));
const y = (second: number) => value(BALL.y, at(second));
const paw = (steps: (typeof ARMS)["yarn"], second: number) =>
  steps!.find((step) => Math.abs(step[0] - at(second)) < 1e-9)!;

it("yumak jesti sıradadır, çizelgesi jestin süresine denktir ve hep ileri gider", () => {
  expect(MOMO_GESTURES).toContain("yarn");
  expect(LENGTH.yarn).toBe(YARN_SECONDS * 1000);
  for (const [when, out] of [BALL.x, BALL.y, BALL.turn, YARN_LOOK.x, YARN_LOOK.y]) {
    expect(out).toHaveLength(when.length);
    expect(out.every(Number.isFinite)).toBe(true);
    expect([when[0], when[when.length - 1]]).toEqual([0, 1]);
    expect(when.every((t, i) => !i || t > when[i - 1])).toBe(true);
  }
});

it("yumak dokununca kaçar, ipinden geri gelir, kucağında durur, sonunda kenardan düşer", () => {
  expect(x(3.45)).toBeLessThan(x(POKE));
  expect(x(4.25)).toBeGreaterThan(x(3.45));
  expect([x(HELD), x(SLIP)]).toEqual([0, 0]);
  expect(x(YARN_SECONDS)).toBeLessThan(-THREAD);
  expect(y(YARN_SECONDS)).toBeGreaterThan(50);
});

it("patisi dürterken ve kavrarken yumağa değer, iki patisi kucağındakini tutar", () => {
  for (const second of [POKE, GRAB]) {
    const [, px, py] = paw(ARMS.yarn, second);
    expect(Math.hypot(px - x(second), py - (y(second) - RADIUS))).toBeLessThan(RADIUS + 2);
  }
  for (const steps of [ARMS.yarn, OTHER_ARM.yarn]) {
    const [, px, py] = paw(steps, HELD);
    expect(Math.hypot(px, py + RADIUS)).toBeLessThan(RADIUS + 2);
  }
});

it("yumak ve ipi yalnızca bu jestte görünür", async () => {
  const shown = () =>
    ["ball", "thread"].map((part) => !!screen.queryByTestId(`momo-yarn-${part}`, { includeHiddenElements: true }));
  const { rerender } = await render(<MomoCat size={84} act={{ gesture: "yarn", at: new Animated.Value(at(HELD)) }} />);
  expect(shown()).toEqual([true, true]);
  await rerender(<MomoCat size={84} act={{ gesture: "lick", at: new Animated.Value(0.5) }} />);
  expect(shown()).toEqual([false, false]);
});
