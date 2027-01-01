import { smooth, type Track } from "@/lib/momo-gesture";

/**
 * Yumakla oynama jesti (0 → 1): yumak kenardan zıplayıp gelir, Momo onu dürter, ipinden geri gelir; iki patisiyle
 * yakalayıp kucağında oynar, yumak kaçıp çubuğun kenarından düşer. Ölçüler tuval birimi (scripts/momo-kedi.mjs), anlar
 * saniye.
 */
export const YARN_SECONDS = 8;
export const at = (second: number) => second / YARN_SECONDS;
/** Yumağın yarıçapı ve yerdeyken ortasının yüksekliği. */
export const RADIUS = 13;
/** İp buradan, çubuğun köşesinden kucağına kadar serilidir; yumağın geçtiği kadarı görünür. */
export const THREAD = 100;

/** Dürttüğü, kucağına çektiği ve kaçırdığı anlar. */
export const POKE = 2.82;
export const GRAB = 4.92;
export const HELD = 5.35;
export const SLIP = 6.25;

/** [saniyede varır, x, nasıl, tepe]: `hop` havadan gider (tepesi bu kadar yüksek), `slow` yavaşlayarak, `roll` hızlanıp yavaşlayarak. */
type Leg = [to: number, x: number, how: "hop" | "slow" | "roll" | "fall", high?: number];
const START = { second: 0.3, x: -166 };
const LEGS: Leg[] = [
  [0.95, -102, "hop", 46],
  [1.28, -84, "hop", 13],
  [2, -59, "slow"],
  [POKE, -59, "roll"],
  [3.45, -88, "slow"],
  [4.25, -60, "roll"],
  [GRAB, -60, "roll"],
  [HELD, 0, "roll"],
  [SLIP, 0, "roll"],
  [6.62, -50, "hop", 30],
  [7.15, -117, "roll"],
  [7.7, -140, "fall", 110],
];
const STEPS = 12;

/** Yumağın yolu: aynı anlarda yeri, yerden yüksekliği (eksi yukarı) ve dönüşü (derece; kaymadan yuvarlanır). */
export const BALL = (() => {
  const times = [0, START.second];
  const x = [START.x, START.x];
  const y = [0, 0];
  let [second, from] = [START.second, START.x];
  for (const [to, end, how, high = 0] of LEGS) {
    for (let s = 1; s <= STEPS; s++) {
      const p = s / STEPS;
      const part = how === "roll" ? (1 - Math.cos(Math.PI * p)) / 2 : how === "slow" ? 1 - (1 - p) ** 2 : p;
      times.push(second + (to - second) * p);
      x.push(from + (end - from) * part);
      y.push(how === "hop" ? -4 * high * p * (1 - p) : how === "fall" ? high * p * p : 0);
    }
    [second, from] = [to, end];
  }
  times.push(YARN_SECONDS);
  x.push(x[x.length - 1]);
  y.push(y[y.length - 1]);
  const when = times.map(at);
  // Kucağındayken patileriyle bir o yana bir bu yana çevirir.
  const spin = (t: number) => (t > HELD && t < SLIP ? 22 * Math.sin(((t - HELD) / (SLIP - HELD)) * Math.PI * 4) : 0);
  const turn = x.map((v, i) => (v / RADIUS) * (180 / Math.PI) + spin(times[i]));
  return { x: [when, x] as Track, y: [when, y] as Track, turn: [when, turn] as Track };
})();
export const BALL_SHOWN: Track = [
  [0, at(0.3), at(0.31), at(7.3), at(7.6), 1],
  [0, 0, 1, 1, 0, 0],
];
/** Gözleriyle yumağı izler. */
const SEEN = [
  0,
  0.3,
  0.62,
  0.95,
  1.28,
  2,
  POKE,
  3.45,
  4.25,
  GRAB,
  HELD,
  SLIP,
  6.42,
  6.62,
  7.15,
  7.5,
  7.7,
  YARN_SECONDS,
];
const nearest = ([when, value]: Track, second: number) => value[when.findIndex((t) => t >= at(second) - 1e-9)];
export const YARN_LOOK: { x: Track; y: Track } = {
  x: [SEEN.map(at), SEEN.map((t) => nearest(BALL.x, t))],
  y: [SEEN.map(at), SEEN.map((t) => nearest(BALL.y, t) - RADIUS)],
};

const plan = (points: [second: number, value: number][]): Track => [
  points.map(([t]) => at(t)),
  points.map(([, v]) => v),
];
export const YARN_MOVES: { head: Track; body: Track; nod: Track; stretch: Track } = {
  // Gelen yumağa döner, merakla eğilir; kucağındayken iki yana sallanır, kaçınca arkasından bakar.
  head: plan([
    [0, 0],
    [0.4, 0],
    [0.9, -7],
    [2, -5],
    [2.35, 6],
    [2.65, -4],
    [3.3, -8],
    [4.1, -5],
    [4.7, -5],
    [GRAB, -9],
    [HELD, 0],
    [5.6, -4],
    [5.85, 4],
    [6.1, -3],
    [SLIP, 0],
    [6.6, -7],
    [7.3, -11],
    [7.65, -11],
    [YARN_SECONDS, 0],
  ]),
  // Atılmadan önce kıpır kıpır olur.
  body: plan([
    [0, 0],
    [4.2, 0],
    [4.3, 1.3],
    [4.42, -1.3],
    [4.54, 1.3],
    [4.66, -1.3],
    [4.76, 0.8],
    [GRAB, -2.2],
    [HELD, 0],
    [6.4, 0],
    [6.65, -1.8],
    [7.1, 0],
    [YARN_SECONDS, 0],
  ]),
  nod: plan([
    [0, 0],
    [2, 0],
    [2.35, 3],
    [2.8, 1],
    [4.1, 1],
    [4.4, 5],
    [4.76, 5],
    [GRAB, 1],
    [HELD, 4],
    [6.1, 4],
    [6.4, -2],
    [7.2, 0],
    [YARN_SECONDS, 0],
  ]),
  stretch: plan([
    [0, 1],
    [4.1, 1],
    [4.4, 0.94],
    [4.76, 0.94],
    [GRAB, 1.03],
    [HELD, 0.98],
    [SLIP, 0.98],
    [6.45, 1.04],
    [6.8, 1],
    [YARN_SECONDS, 1],
  ]),
};
/** Kucağında oynarken keyiften gözlerini yumar. */
export const YARN_SHUT = [0, at(5.5), at(5.53), at(6.12), at(6.15), 1];
/** Bıyıkları: dürterken ve atılırken öne kalkar. */
export const YARN_WHISKERS: Track = smooth(
  plan([
    [0, 0],
    [2.1, 0],
    [2.3, 10],
    [2.5, 2],
    [POKE, 12],
    [3.1, 0],
    [4.2, 8],
    [4.7, 8],
    [GRAB, 17],
    [HELD, 0],
    [SLIP, 0],
    [6.4, 14],
    [6.9, 0],
    [YARN_SECONDS, 0],
  ]),
  3,
);
