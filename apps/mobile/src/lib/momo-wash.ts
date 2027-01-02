import type { Track } from "@/lib/momo-gesture";

/**
 * Temizlenme jestinin çizelgesi (0 → 1): patisini yalar, onunla yüzünü üç kez siler (kol: momo-arm.tsx), sonra arka
 * bacağını kaldırıp başını yandan karnına eğer ve aşağıdan yukarı yalar.
 */
export const BELLY_LICKS = [0.67, 0.727, 0.784, 0.841, 0.898];
/** Dilin karnında kaldığı süre: bu sırada başı yukarı çıkar. */
const STROKE = 0.032;
const BACK = 0.045;

export const WASH_MOVES: { head: Track; body: Track; nod: Track } = {
  head: [
    [0, 0.05, 0.118, 0.151, 0.185, 0.218, 0.252, 0.294, 0.336, 0.378, 0.42, 0.462, 0.504, 0.58, 0.65, 0.94, 0.985, 1],
    [0, -2, -5, 0, -5, 0, -5, -14, -7, -14, -7, -14, -7, 0, 34, 34, 0, 0],
  ],
  body: [
    [0, 1],
    [0, 0],
  ],
  nod: [
    [
      ...[0, 0.084, 0.252, 0.294, 0.336, 0.378, 0.42, 0.462, 0.504, 0.58],
      ...BELLY_LICKS.flatMap((t) => [t, t + STROKE]),
      ...[0.94, 0.985, 1],
    ],
    [...[0, 0, 0, 9, 4, 9, 4, 9, 4, 0], ...BELLY_LICKS.flatMap(() => [31, 18]), ...[20, 0, 0]],
  ],
};
/** Dilin boyu (kat): patide kısa, karnında uzun. */
export const WASH_TONGUE: Track = [
  [
    ...[0, 0.084, 0.118, 0.151, 0.185, 0.218, 0.252, 0.286],
    ...BELLY_LICKS.flatMap((t) => [t - 0.01, t, t + STROKE, t + BACK]),
    1,
  ],
  [...[0, 0, 1, 0.5, 1, 0.5, 1, 0], ...BELLY_LICKS.flatMap(() => [0.15, 1.5, 1.4, 0.15]).slice(0, -1), 0, 0],
];
/** Arka bacağın kalkışı (kat): görünmezken gövdenin arkasındadır. */
export const LEG_UP: { grown: Track; shown: Track } = {
  grown: [
    [0, 0.57, 0.625, 0.645, 0.94, 0.98, 1],
    [0.35, 0.35, 1.08, 1, 1, 0.35, 0.35],
  ],
  shown: [
    [0, 0.57, 0.572, 0.978, 0.98, 1],
    [0, 0, 1, 1, 0, 0],
  ],
};
/** Ön bacakları yüzünü silerken başının önünde, karnına eğilince arkasındadır: yer değiştirdiği an yerde ve baş diktir. */
export const UNDER: Track = [
  [0, 0.576, 0.577, 0.99, 0.991, 1],
  [0, 0, 1, 1, 0, 0],
];
export const OVER: Track = [UNDER[0], UNDER[1].map((v) => 1 - v)];
