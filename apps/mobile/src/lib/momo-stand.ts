import { smooth, type Track } from "@/lib/momo-gesture";

/**
 * Tırmalama jestinin çizelgesi (0 → 1): Momo arka ayaklarının üstünde doğrulur, iki patisiyle önünde
 * yan yana, kapıyı açtırmak ister gibi sırayla tırmalar,
 * yeniden oturur. Ölçüler tuval birimi (scripts/momo-kedi.mjs); x ve y patinin kendi yanında, aynası öbür patide.
 */
export const SWIPES = Array.from({ length: 8 }, (_, i) => {
  const from = 0.2 + i * 0.073;
  const lap = Math.floor(i / 2) % 2;
  return {
    other: i % 2 === 1,
    from,
    to: from + 0.055,
    x: lap ? -26 : -30,
    top: lap ? -60 : -63,
    bottom: lap ? -16 : -18,
  };
});
/** Doğrulunca gövdenin yerden yüksekliği. */
export const TALL = 26;
export const RISE: Track = smooth([
  [0, 0.06, 0.16, 0.82, 0.91, 1],
  [0, 0, -TALL, -TALL, 0, 0],
]);
/** Ayakta duran gövdenin göründüğü anlar; oturan gövde o tam görününce silinir, arada saydam kare kalmaz. */
export const UPRIGHT: Track = [
  [0, 0.062, 0.063, 0.908, 0.909, 1],
  [0, 0, 1, 1, 0, 0],
];
export const SEATED: Track = [
  [0, 0.063, 0.064, 0.907, 0.908, 1],
  [1, 1, 0, 0, 1, 1],
];
