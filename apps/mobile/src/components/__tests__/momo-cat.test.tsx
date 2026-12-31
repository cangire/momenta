import { act, render, screen } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";

import { ARMS, HIDDEN, LINKS as ARM_LINKS, ROOT } from "@/components/momo-arm";
import { MomoCat } from "@/components/momo-cat";
import { FLICKS } from "@/components/momo-ears";
import { fall, KERNELS, MomoPopcorn } from "@/components/momo-popcorn";
import { linkAngles, LINKS } from "@/components/momo-tail";
import {
  EVERY_MS,
  FIRST_MS,
  FLAP,
  FLIGHT,
  gaze,
  LENGTH,
  MOMO_GESTURES,
  MOVES,
  resetGestures,
  smooth,
} from "@/lib/momo-gesture";
import { useReducedMotion } from "@/lib/reduced-motion";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: jest.fn(() => false) }));

const id = (testID: string) => screen.queryByTestId(testID, { includeHiddenElements: true });
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  resetGestures();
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
      _isUsingNativeDriver: () => false,
    } as unknown as Animated.CompositeAnimation;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("jestler arada bir ve sırayla oynar, aralarında sakin oturur", async () => {
  await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
  expect(id("momo-lick")).toBeNull();
  await pass(FIRST_MS);
  expect(id("momo-lick")).toBeTruthy();
  await pass(LENGTH.lick);
  expect(id("momo-lick")).toBeNull();
  await pass(EVERY_MS - 1);
  expect(id("momo-push")).toBeNull();
  await pass(1);
  expect(id("momo-push")).toBeTruthy();
  expect(id("momo-popcorn")).toBeTruthy();
});

it("sıra sayfadan çıkınca kaldığı yerden sürer: kısa ziyaretlerde hep aynı jest görülmez", async () => {
  const seen: string[] = [];
  for (const g of MOMO_GESTURES) {
    const view = await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
    await pass(FIRST_MS);
    if (id(`momo-${g}`)) seen.push(g);
    if (g === "chase") expect(id("momo-butterfly")).toBeTruthy();
    await view.unmount();
  }
  expect(seen).toEqual(MOMO_GESTURES);
});

it("uyurken yalnızca esner", async () => {
  await render(<MomoCat size={84} mood="sleep" gestures={MOMO_GESTURES} />);
  await pass(FIRST_MS);
  expect(id("momo-yawn")).toBeTruthy();
});

it("kelebek dışarıdan gelip gider, kanadı hep oynar; gözler onu izler ve sonunda düz bakar", () => {
  for (const [at, value] of [FLIGHT.x, FLIGHT.y, FLAP, gaze().x, gaze().y]) {
    expect(value).toHaveLength(at.length);
    expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
    expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
  }
  const { x, y } = gaze(3);
  expect(x[1].every((dx, i) => Math.hypot(dx, y[1][i]) <= 3.001)).toBe(true);
  expect(Math.hypot(x[1][x[1].length - 1], y[1][y[1].length - 1])).toBeCloseTo(0);
  // Burnuna konunca aşağı, burnuna bakar.
  const landed = x[0].findIndex((t) => t >= 0.8);
  expect(y[1][landed]).toBeGreaterThan(2);
});

it("takılan gözlük şapkayla durur, kulaklık şapkanın yerine geçer; yaz gözlüğü ikinci gözlükle çakışmaz", async () => {
  await render(<MomoCat size={84} season="winter" gear="cinema" />);
  expect([id("momo-gear-cinema"), id("momo-hat-winter")].every(Boolean)).toBe(true);
  await screen.rerender(<MomoCat size={84} season="winter" gear="headphones" />);
  expect(id("momo-hat-winter")).toBeNull();
  await screen.rerender(<MomoCat size={84} season="summer" gear="reading" />);
  expect(id("momo-hat-summer")).toBeNull();
});

it("hareket azaltıldığında ve jest istenmediğinde oynamaz", async () => {
  const quiet = async (ui: React.ReactElement) => {
    const view = await render(ui);
    await pass(FIRST_MS + 100);
    expect(id("momo-lick")).toBeNull();
    await view.unmount();
  };
  await quiet(<MomoCat size={84} />);
  jest.mocked(useReducedMotion).mockReturnValue(true);
  await quiet(<MomoCat size={84} gestures={MOMO_GESTURES} />);
});

it("hareket çizelgeleri düzgün: anlar 0'dan 1'e artar, her ana bir değer düşer", () => {
  for (const { paw, head, body } of Object.values(MOVES))
    for (const [at, value] of [...(paw ? [paw, smooth(paw)] : []), head, body, smooth(head), smooth(body)]) {
      expect(value).toHaveLength(at.length);
      expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
      expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    }
});

it("yumuşatma ana noktaları korur; düşüş gittikçe hızlanır ve sonunda durur", () => {
  const [at, value] = smooth([
    [0, 0.5, 1],
    [0, 10, 0],
  ]);
  expect(value[at.indexOf(0.5)]).toBeCloseTo(10);
  const [, y] = fall(0.6, 0.8, 2);
  const steps = y.slice(1, -1).map((v, i) => y[i + 2] - v);
  expect(steps.slice(0, -1).every((d, i) => !i || d > steps[i - 1])).toBe(true);
  expect(steps[steps.length - 1]).toBe(0);
});

it("mısırlar vuruşta ve düşerken dökülür; sonunda kutu boş kalır", async () => {
  expect(KERNELS.filter((k) => k.from < 0.65)).toHaveLength(4);
  // Kalanı iki yana, farklı anlarda dökülür: kutu bir anda değil, giderek boşalır.
  const spilled = KERNELS.filter((k) => k.from >= 0.68);
  expect(new Set(spilled.map((k) => k.from)).size).toBe(8);
  expect(new Set(spilled.map((k) => Math.sign(k.dx))).size).toBe(2);
  expect(KERNELS.every((k) => k.to < 1)).toBe(true);

  const inside = async (at: number) => {
    const view = await render(<MomoPopcorn at={new Animated.Value(at)} size={84} />);
    const count = screen
      .getAllByTestId("momo-popcorn-inside", { includeHiddenElements: true })
      .filter((k) => StyleSheet.flatten(k.props.style).opacity === 1).length;
    await view.unmount();
    return count;
  };
  expect([await inside(0.3), await inside(0.65), await inside(0.74), await inside(0.82)]).toEqual([12, 8, 4, 0]);
});

it("kuyruk dalgası kesintisiz döner ve uca doğru daha çok kıvrılır", () => {
  const spread = LINKS.map((_, i) => {
    const angles = linkAngles(i);
    expect(angles[0]).toBeCloseTo(angles[angles.length - 1]);
    return Math.max(...angles) - Math.min(...angles);
  });
  expect(spread.every((s, i) => !i || s > spread[i - 1])).toBe(true);
  // Uyurken aynı kıvrımın küçüğü.
  const calm = linkAngles(LINKS.length - 1, 0.45);
  expect(Math.max(...calm) - Math.min(...calm)).toBeLessThan(spread[LINKS.length - 1] / 2);
});

it("kulaklar arada bir seğirir: çoğu zaman kıpırtısız, dalga başta ve sonda durur", () => {
  for (const [at, angle] of Object.values(FLICKS)) {
    expect(angle).toHaveLength(at.length);
    expect([at[0], at[at.length - 1], angle[0], angle[angle.length - 1]]).toEqual([0, 1, 0, 0]);
    expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    const moving = at.reduce((sum, x, i) => (i && (angle[i] || angle[i - 1]) ? sum + x - at[i - 1] : sum), 0);
    expect(moving).toBeLessThan(0.3);
  }
});

it("jestler dinlenme duruşunda başlar ve biter: pati gövdede, baş ve beden dik", () => {
  for (const { paw, head, body } of Object.values(MOVES)) {
    // Pati gövdeye indikten sonra silinir (son %10'da kıpırdamaz).
    if (paw) {
      const [at, value] = paw;
      expect(value[at.length - 2]).toBe(-70);
      expect(at[at.length - 2]).toBeLessThanOrEqual(0.9);
      expect([value[0], value[at.length - 1]]).toEqual([-70, -70]);
    }
    const ends = ([, value]: [number[], number[]]) => [value[0], value[value.length - 1]];
    expect([ends(head), ends(body)]).toEqual([
      [0, 0],
      [0, 0],
    ]);
  }
});

it("uzanan kol gövdenin arkasında başlar ve oraya döner; en uzun hâlinde kökü yine gövdede kalır", () => {
  for (const { reach, lift, curl } of Object.values(ARMS)) {
    for (const [at, value] of [reach, lift, curl]) {
      expect(value).toHaveLength(at.length);
      expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
      expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    }
    const out = reach[1];
    expect([out[0], out[out.length - 1]]).toEqual([0, 0]);
    // Gövdenin kenarı (-34) geçilmesin.
    expect(ROOT + HIDDEN - Math.max(...out)).toBeGreaterThan(-30);
  }
  // Kıvrım eklemlere paylaşılır: bilekten kırılmaz, hiçbir eklem tek başına keskin dönmez.
  expect(ARM_LINKS.reduce((sum, l) => sum + l.share, 0)).toBeCloseTo(1);
  expect(Math.max(...ARM_LINKS.map((l) => l.share))).toBeLessThan(0.4);
});
