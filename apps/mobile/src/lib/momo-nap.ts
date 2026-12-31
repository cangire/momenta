import { fall, smooth, type Track } from "@/lib/momo-gesture";

/**
 * Kutu jestinin çizelgesi (`at` 0 → 1). Baş hep aynı baştır, yalnızca yeri değişir; gövde duruşa göre değişir: oturan,
 * sıçrayan, kutuda kıvrılan. Gelen gövde tam görünmeden giden silinmez: arada saydam kare kalmaz.
 */
/** Yürüdüğü aralıklar: kutu gelirken yana, çıkınca kutuyu önünde iterek yerine. */
const ASIDE = [0.0255, 0.0848];
const HOME = [0.8, 0.845];
const LEAP_IN = 0.1485;
const IN = 0.1909;
const LEAP_OUT = 0.7339;
const OUT = 0.7721;
/** Kutunun durduğu yer ve Momo'nun yana çekildiği yer (tuval birimi): ikisi yan yana, ekrana sığar. */
export const BOX_AT = -40;
const BESIDE = 50;
/** Dışarı atlayınca kutunun yanına iner. */
const LANDED = 36;

/** Başın yeri (oturduğu yere göre, tuval birimi), eğimi (derece) ve boyu. */
export const NAP_HEAD: { x: Track; y: Track; tilt: Track; scale: Track } = {
  x: smooth([
    [0, ...ASIDE, LEAP_IN, IN, 0.2291, 0.5939, 0.6236, 0.7212, LEAP_OUT, OUT, ...HOME, 1],
    [0, 0, BESIDE, BESIDE, -46, -48, -48, -40, -40, -40, LANDED, LANDED, 0, 0],
  ]),
  y: smooth([
    [
      0,
      0.017,
      0.0288,
      0.0424,
      0.056,
      0.0696,
      0.0815,
      0.0916,
      0.1273,
      LEAP_IN,
      0.168,
      IN,
      0.2079,
      0.2291,
      0.3055,
      0.3733,
      0.4412,
      0.5091,
      0.5855,
      0.6194,
      0.6576,
      0.6788,
      0.7212,
      LEAP_OUT,
      0.7518,
      OUT,
      0.7848,
      0.7976,
      0.803,
      0.814,
      0.825,
      0.836,
      0.844,
      0.853,
      1,
    ],
    [
      0, 0, 18, 20, 18, 20, 18, 0, 0, 13, -14, 16, 41, 37, 38, 36, 38, 36, 37, 8, 6, 16, 16, 25, -18, 0, 11, 0, 18, 20,
      18, 20, 18, 0, 0,
    ],
  ]),
  tilt: smooth([
    [
      0,
      0.017,
      0.0288,
      0.0815,
      0.1018,
      0.1273,
      LEAP_IN,
      0.168,
      IN,
      0.2291,
      0.5855,
      0.6194,
      0.6576,
      0.6703,
      0.683,
      0.6958,
      0.7085,
      0.7212,
      LEAP_OUT,
      0.7518,
      OUT,
      0.7976,
      0.803,
      0.844,
      0.855,
      0.885,
      0.9,
      0.93,
      0.965,
      1,
    ],
    [0, 0, 4, 4, -8, -8, 6, 4, -12, -21, -21, 5, 5, -8, 8, -6, 4, 0, -5, -4, 8, 0, -4, -4, 0, 5, -5, -11, -11, 0],
  ]),
  scale: smooth([
    [0, 0.168, 0.2291, 0.5855, 0.6364, LEAP_OUT, 0.7518, 1],
    [1, 1, 0.8, 0.8, 0.88, 0.88, 1, 1],
  ]),
};
/** Oturan gövde: yürürken ve sıçrarken görünmez, öncesinde ve sonrasında ezilip doğrulur. */
export const SITTER: { x: Track; tall: Track; shown: Track } = {
  x: smooth([
    [0, ...ASIDE, 0.2545, 0.3394, ...HOME, 1],
    [0, 0, BESIDE, BESIDE, LANDED, LANDED, 0, 0],
  ]),
  tall: smooth([
    [0, 0.0153, 0.0255, ASIDE[1], 0.095, 0.1273, LEAP_IN, 0.2545, OUT, 0.7848, 0.7976, HOME[0], HOME[1], 0.853, 1],
    [1, 1, 0.74, 0.74, 1, 1, 0.72, 0.8, 0.8, 0.76, 1, 0.8, 0.8, 1, 1],
  ]),
  shown: [
    [0, ...[ASIDE, [LEAP_IN, OUT], HOME].flatMap(([from, to]) => [from, from + 0.001, to - 0.001, to]), 1],
    [1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1],
  ],
};
/** Sıçrayan gövde başın peşinden gider; dönüşte aynalıdır. Başın sıçrama resmindeki yeri (-28,-84). */
const airborne = (from: number, to: number, head: Track, by: number): Track => {
  const inside = head[0].map((t, i) => [t, head[1][i] + by]).filter(([t]) => t >= from - 1e-6 && t <= to + 1e-6);
  return [
    [0, ...inside.map(([t]) => t), 1],
    [inside[0][1], ...inside.map(([, v]) => v), inside[inside.length - 1][1]],
  ];
};
const flight = (from: number, to: number, side: 1 | -1) => ({
  x: airborne(from, to, NAP_HEAD.x, 28 * side),
  y: airborne(from, to, NAP_HEAD.y, 6),
  tilt: smooth([
    [0, from, to, 1],
    [10, 10, -20, -20],
  ]),
  shown: [
    [0, from - 0.001, from, to, to + 0.001, 1],
    [0, 0, 1, 1, 0, 0],
  ] as Track,
  side,
});
export const LEAPS = [flight(LEAP_IN, IN, 1), flight(LEAP_OUT, OUT, -1)];
const STEP_MS = 0.0081;
/** Yürüyen gövde: iki adım resmi sırayla görünür, başın peşinden gider. */
const stroll = ([from, to]: number[], side: 1 | -1) => {
  const count = Math.round((to - from) / STEP_MS);
  const step = (to - from) / count;
  const shown = (odd: number): Track => {
    const track: Track = [[0], [0]];
    for (let i = 0; i < count; i++) {
      if (i % 2 !== odd) continue;
      const start = from + i * step;
      track[0].push(start - 0.001, start, start + step, start + step + 0.001);
      track[1].push(0, 1, 1, 0);
    }
    return [
      [...track[0], 1],
      [...track[1], 0],
    ];
  };
  return { x: airborne(from, to, NAP_HEAD.x, 28 * side), steps: [shown(0), shown(1)], side };
};
export const WALKS = [stroll(ASIDE, -1), stroll(HOME, 1)];
/** Kutuda kıvrılan sırtı: soluk alır, uyanınca yükselip alçalır. */
export const CURLED: { tall: Track; shown: Track } = {
  tall: smooth([
    [0, IN, 0.2079, 0.2291, 0.3055, 0.3733, 0.4412, 0.5091, 0.5855, 0.6279, 0.6788, LEAP_OUT, 1],
    [0.7, 0.7, 0.85, 1, 0.96, 1.03, 0.96, 1.03, 1, 1.15, 1, 0.8, 0.8],
  ]),
  shown: [
    [0, IN - 0.001, IN, LEAP_OUT, LEAP_OUT + 0.001, 1],
    [0, 0, 1, 1, 0, 0],
  ],
}; /** Kenardan sarkan pati ve kuyruk: yerleşince çıkar, sıçramadan önce çekilir. */
export const DRAPED: Track = smooth([
  [0, 0.2121, 0.2376, 0.7127, LEAP_OUT - 0.003, 1],
  [0, 0, 1, 1, 0, 0],
]);
/** Patisiyle dokunduğu ve kutunun düştüğü an. */
const TAP = 0.9;
const DROP = 0.915;
/** Çubuğun kenarında, yarısı boşlukta durduğu yer. */
const BRINK = -84;
/**
 * Kutu yandan kayarak gelir, Momo atlayınca esner. Çıkınca Momo onu önünde iterek kenara getirir; kutu orada sallanır,
 * patisi değince devrilip düşer.
 */
export const CARTON: { x: Track; y: Track; tilt: Track; tall: Track; shown: Track } = {
  x: smooth([
    [0, 0.0764, HOME[0] + 0.003, HOME[1], 0.856, TAP, DROP, 0.965, 1],
    [-190, BOX_AT, BOX_AT, BRINK + 2, BRINK, BRINK, BRINK - 6, BRINK - 28, BRINK - 28],
  ]),
  y: fall(DROP, 0.965, 215),
  tilt: smooth([
    [0, HOME[1], 0.856, 0.868, 0.88, TAP, DROP, 0.965, 1],
    [0, 0, -7, 2, -3, -2, -16, -120, -120],
  ]),
  tall: smooth([
    [0, IN, 0.2036, 0.2248, 0.6661, 0.683, 0.7, 0.7212, LEAP_OUT, 0.7467, 1],
    [1, 1, 0.86, 1, 1, 1.04, 0.98, 1, 0.92, 1, 1],
  ]),
  shown: [
    [0, 0.958, 0.966, 1],
    [1, 1, 0, 0],
  ],
};
/** Uykudaki z'lerin çıktığı anlar: kutuda ve gece (orada dalga boyunca döner). */
export const NAP_SNORES = [0.2715, 0.3479, 0.4242, 0.5006];
export const NIGHT_SNORES = [0.05, 0.38, 0.7];

/** Gece kıvrılıp yatarken başın gideceği yer. */
export const LIE_HEAD = { x: -20, y: 47, tilt: -16, scale: 0.82 };
export const LIE_MS = 650;
