import type { Track } from "@/lib/momo-gesture";
import { AWAY, BACK, HOME, LEAP_IN, LEAVE, PUSH, SAT } from "@/lib/momo-nap";
import { EDGE, NAP_SECONDS, plan, sec } from "@/lib/momo-plan";

/** Yürüdüğü aralıklar (saniye): gövdesi yandandır. */
export const STROLLS: [from: number, to: number][] = [
  [LEAVE, SAT],
  [PUSH, HOME],
  [AWAY, BACK],
];
/** Yola çıkmadan başını çevirmeye başlar, oturduktan sonra bitirir (saniye). */
const EARLY = 0.25;
const LATE = 0.1;
/** Yüzünün yana dönük olduğu aralıklar: yürüyüşler ve kutuya atlayışı. Uçlarında yüzü tam karşıya bakar. */
const TURNS: [from: number, start: number, end: number, to: number][] = [
  ...STROLLS.map(([from, to]): [number, number, number, number] => [from - EARLY, from + LATE, to - LATE, to + EARLY]),
  [LEAP_IN - EARLY, LEAP_IN + LATE, 6.3, 6.6],
];
TURNS.sort((a, b) => a[0] - b[0]);

/** Yüzünün dönüşü: 0 karşıya bakar, 1 gittiği yana döner. */
export const TURN: Track = plan([
  [0, 0],
  ...TURNS.flatMap(([from, start, end, to]): [number, number][] => [
    [from, 0],
    [start, 1],
    [end, 1],
    [to, 0],
  ]),
  [NAP_SECONDS, 0],
]);
const shown = (rest: number, late: number): Track => {
  const points = TURNS.flatMap(([from, , , to]) => [
    [sec(from) + late, rest],
    [sec(from) + late + EDGE, 1 - rest],
    [sec(to) - late - EDGE, 1 - rest],
    [sec(to) - late, rest],
  ]);
  return [
    [0, ...points.map(([t]) => t), 1],
    [rest, ...points.map(([, v]) => v), rest],
  ];
};
/** Dönen baş ile duran baş, dönüş sıfırken üst üsteyken değişir: gelen tam görünmeden giden silinmez. */
export const SIDE = shown(0, 0);
export const FRONT = shown(1, EDGE);

/**
 * Tam dönünce yüzündeki parçaların kaydığı yer (tuval birimi) ve daraldığı oran. Öne çıkan daha çok kayar: burun en
 * çok, alnı az; uzaktaki göz daralır, iki göz birbirine yaklaşır.
 */
export const SHIFT = {
  farEye: { x: -15, wide: 0.66 },
  nearEye: { x: -21, wide: 0.93 },
  muzzle: { x: -33, wide: 1 },
  nose: { x: -37, wide: 1 },
  brow: { x: -14, wide: 1 },
  farEar: { x: 3, wide: 0.9 },
  nearEar: { x: -3, wide: 1 },
  farWhisker: { x: -15, wide: 0.7 },
  nearWhisker: { x: -25, wide: 1 },
  glasses: { x: -18, wide: 0.86 },
  hat: { x: -4, wide: 1 },
};
