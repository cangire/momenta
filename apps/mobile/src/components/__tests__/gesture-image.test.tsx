import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { EVERY_MS, FIRST_MS, LENGTH, MOMO_GESTURES, type MomoGesture } from "@/lib/momo-gesture";
import { resetGestures } from "@/lib/momo-play";
import { shuffled } from "@/lib/shuffled";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => false }));

const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const images = () =>
  screen.root!.queryAll((node) => node.type === "Image" && !!node.props.onLoad && node.props.fadeDuration === 0);
const upright = (image: { props: Record<string, unknown> }) => JSON.stringify(image.props.source).includes("upright");
const SCRATCH: MomoGesture[] = ["scratch"];
const PAW: MomoGesture[] = ["paw"];
let played: number[] = [];

beforeEach(() => {
  resetGestures();
  played = [];
  jest.useFakeTimers();
  jest.spyOn(Animated, "timing").mockImplementation((_, config) => {
    return {
      start: () => void played.push(config.duration!),
      stop: () => {},
      reset: () => {},
      _isUsingNativeDriver: () => false,
    } as unknown as Animated.CompositeAnimation;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("tırmalama, gövdesinin resimleri yüklenmeden oynamaya başlamaz", async () => {
  await render(<MomoCat size={84} gestures={SCRATCH} />);
  await pass(FIRST_MS);
  expect(screen.getByTestId("momo-hind", { includeHiddenElements: true })).toBeTruthy();
  expect(played).not.toContain(LENGTH.scratch);
  for (const image of images()) await fireEvent(image, "load");
  expect(played.filter((ms) => ms === LENGTH.scratch)).toHaveLength(1);
  await pass(5000);
  expect(played.filter((ms) => ms === LENGTH.scratch)).toHaveLength(1);
});

const hind = () => screen.queryByTestId("momo-hind", { includeHiddenElements: true });
it("resimler ne kadar gecikirse geciksin jest eksikle başlamaz; gelince oynar", async () => {
  await render(<MomoCat size={84} gestures={SCRATCH} />);
  await pass(FIRST_MS);
  for (const image of images()) if (!upright(image)) await fireEvent(image, "load");
  await pass(60_000);
  expect(played).not.toContain(LENGTH.scratch);
  for (const image of images()) if (upright(image)) await fireEvent(image, "load");
  expect(played.filter((ms) => ms === LENGTH.scratch)).toHaveLength(1);
});

it("resim hata verirse jest gövdesiz oynamaz: atlanır, sonra yeniden denenir", async () => {
  await render(<MomoCat size={84} gestures={SCRATCH} />);
  await pass(FIRST_MS);
  for (const image of images()) await fireEvent(image, upright(image) ? "error" : "load");
  expect(hind()).toBeNull();
  await pass(EVERY_MS);
  expect(hind()).toBeTruthy();
  expect(played).not.toContain(LENGTH.scratch);
  for (const image of images()) await fireEvent(image, "load");
  expect(played.filter((ms) => ms === LENGTH.scratch)).toHaveLength(1);
});

it("resmi olmayan jest hiç beklemez", async () => {
  await render(<MomoCat size={84} gestures={PAW} />);
  await pass(FIRST_MS);
  expect(played).toContain(LENGTH.paw);
});

it("jestler karışık sırayla gelir: her turda hepsi bir kez, aynısı art arda değil", () => {
  const next = shuffled(MOMO_GESTURES);
  const seen = Array.from({ length: MOMO_GESTURES.length * 30 }, next);
  expect(seen.every((g, i) => !i || g !== seen[i - 1])).toBe(true);
  for (let i = 0; i < seen.length; i += MOMO_GESTURES.length)
    expect([...seen.slice(i, i + MOMO_GESTURES.length)].sort()).toEqual([...MOMO_GESTURES].sort());
  expect(shuffled(["tek"])()).toBe("tek");
});
