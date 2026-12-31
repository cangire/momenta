import type { Track } from "@/lib/momo-gesture";
import { AWAY, BACK, HOME, LEAVE, PUSH, SAT } from "@/lib/momo-nap";
import { EDGE, sec } from "@/lib/momo-plan";

/** Yürüdüğü aralıklar (saniye): gövdesi yandandır, başı da yandan görünür. Otururken yüzü bize dönüktür. */
export const STROLLS: [from: number, to: number][] = [
  [LEAVE, SAT],
  [PUSH, HOME],
  [AWAY, BACK],
];
/** Başını çevirdiği süre (saniye) ve o an daraldığı oran: iki resim en dar yerinde değişir. */
const TURN = 0.1;
const NARROW = 0.72;

const track = (points: (from: number, to: number) => [number, number][], rest: number): Track => {
  const all = [[0, rest], ...STROLLS.flatMap(([from, to]) => points(sec(from), sec(to))), [1, rest]];
  return [all.map(([t]) => t), all.map(([, v]) => v)];
};
const turn = sec(TURN);
/** Gelen baş tam görünmeden giden silinmez. */
export const SIDE: { shown: Track; wide: Track } = {
  shown: track(
    (from, to) => [
      [from - EDGE, 0],
      [from, 1],
      [to, 1],
      [to + EDGE, 0],
    ],
    0,
  ),
  wide: track(
    (from, to) => [
      [from, NARROW],
      [from + turn, 1],
      [to - turn, 1],
      [to, NARROW],
    ],
    NARROW,
  ),
};
export const FRONT: { shown: Track; wide: Track } = {
  shown: track(
    (from, to) => [
      [from, 1],
      [from + EDGE, 0],
      [to - EDGE, 0],
      [to, 1],
    ],
    1,
  ),
  wide: track(
    (from, to) => [
      [from - turn, 1],
      [from, NARROW],
      [to, NARROW],
      [to + turn, 1],
    ],
    1,
  ),
};
