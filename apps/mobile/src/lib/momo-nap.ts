import { fall, smooth, type Track } from "@/lib/momo-gesture";

/**
 * Kutu jestinin çizelgesi. Momo ekranın dışına yürür, kutuyu ağzında getirip bırakır, içine girip uyur; uyanınca
 * içinden çıkıp kutuyu iterek yerine döner ve düşürür. Baş hep aynı baştır, yalnızca yeri değişir; gövde duruşa göre
 * değişir. Gelen gövde tam görünmeden giden silinmez: arada saydam kare kalmaz.
 */
export const NAP_SECONDS = 20.5;
/** Saniyeyi jestin 0 → 1 ilerleyişine çevirir. */
export const sec = (t: number) => t / NAP_SECONDS;
/** Saniye ile yazılmış yumuşak çizelge. */
const plan = (points: [second: number, value: number][]): Track =>
  smooth([points.map(([t]) => sec(t)), points.map(([, v]) => v)]);

/** Yürüyüşler: dışarı, ağzında kutuyla geri, kutuyu iterek yerine. */
const LEAVE = 0.45;
const RETURN = 2.4;
const ARRIVE = 4.5;
const LEAP_IN = 5.25;
const IN = 6.05;
const LEAP_OUT = 14.6;
const OUT = 15.4;
const PUSH = 16;
const HOME = 17.3;
/** Patisiyle dokunduğu ve kutunun düştüğü an. */
export const TAP = 18.21;
const DROP = 18.46;
const GONE = 19.28;

/** Yerler (tuval birimi): ekranın dışı, kutuyu bıraktığı yer, kutu, atlayınca indiği yer, çubuğun kenarı. */
const AWAY = -215;
export const BOX_AT = -10;
/** Kutunun kenarını ağzında tutar: başından bu kadar öndedir. */
const HELD = 46;
const PLACE = BOX_AT - HELD;
const LANDED = 64;
const BRINK = -82;

const STEP = 0.14;
/** Yürürken baş alçalır, her adımda biraz oynar. */
const bob = (from: number, to: number): [number, number][] => {
  const count = Math.round((to - from) / STEP);
  return Array.from({ length: count + 1 }, (_, i) => [from + ((to - from) * i) / count, i % 2 ? 20.5 : 18]);
};
const breathing: [number, number][] = [6.6, 7.7, 8.8, 9.9, 11, 12.2].map((t, i) => [t, i % 2 ? 24 : 26]);

/** Başın yeri (oturduğu yere göre, tuval birimi), eğimi (derece) ve boyu. */
export const NAP_HEAD: { x: Track; y: Track; tilt: Track; scale: Track } = {
  x: plan([
    [0, 0],
    [LEAVE, 0],
    [RETURN, AWAY],
    [ARRIVE, PLACE],
    [LEAP_IN, PLACE],
    [5.85, BOX_AT + 38],
    [IN, BOX_AT + 38],
    [6.6, BOX_AT - 8],
    [12.2, BOX_AT - 8],
    [12.7, BOX_AT],
    [14.2, BOX_AT],
    [LEAP_OUT, BOX_AT + 16],
    [OUT, LANDED],
    [PUSH, LANDED],
    [HOME, 0],
    [NAP_SECONDS, 0],
  ]),
  y: plan([
    [0, 0],
    [0.2, 0],
    ...bob(LEAVE, ARRIVE),
    // Kutuyu yere bırakır, çömelip atlar.
    [4.85, 29],
    [5.05, 20],
    [LEAP_IN, 26],
    [5.55, -22],
    [5.85, 4],
    [IN, 32],
    ...breathing,
    // Gerinir, silkelenir, kutunun içinde doğrulup dışarı atlar.
    [12.7, 2],
    [13.2, 0],
    [13.4, 8],
    [14.1, 8],
    [14.3, 14],
    [LEAP_OUT, -27],
    [14.9, -35],
    [OUT, 0],
    [15.6, 11],
    [15.8, 0],
    [PUSH - 0.05, 4],
    ...bob(PUSH + 0.05, HOME - 0.05),
    [HOME + 0.15, 0],
    [NAP_SECONDS, 0],
  ]),
  tilt: plan([
    [0, 0],
    [0.2, 0],
    [LEAVE, -4],
    [RETURN - 0.1, -4],
    [RETURN, 5],
    [ARRIVE, 5],
    [4.85, 9],
    [LEAP_IN, -5],
    [5.55, -4],
    [IN, 10],
    [6.6, -21],
    [12.2, -21],
    [12.7, 5],
    [13.2, 5],
    [13.4, -8],
    [13.6, 8],
    [13.8, -6],
    [14, 4],
    [14.2, 0],
    [LEAP_OUT, -10],
    [14.9, -4],
    [OUT, 8],
    [15.8, 0],
    [PUSH + 0.05, -4],
    [HOME - 0.05, -4],
    [HOME + 0.2, 0],
    [17.9, 5],
    [TAP, -5],
    [18.7, -11],
    [19.4, -11],
    [20, 0],
    [NAP_SECONDS, 0],
  ]),
  scale: plan([
    [0, 1],
    [5.55, 1],
    [6.6, 0.9],
    [12.2, 0.9],
    [12.8, 0.95],
    [14.2, 0.95],
    [LEAP_OUT, 1],
    [NAP_SECONDS, 1],
  ]),
};

const EDGE = 0.001;
/** Oturan gövde: yürürken, sıçrarken ve kutudayken görünmez, öncesinde ve sonrasında ezilip doğrulur. */
export const SITTER: { x: Track; tall: Track; shown: Track } = {
  x: plan([
    [0, 0],
    [LEAVE, 0],
    [8, LANDED],
    [PUSH, LANDED],
    [HOME, 0],
    [NAP_SECONDS, 0],
  ]),
  tall: plan([
    [0, 1],
    [0.2, 1],
    [LEAVE, 0.74],
    [OUT, 0.8],
    [15.6, 0.76],
    [15.8, 1],
    [PUSH, 0.8],
    [HOME, 0.8],
    [HOME + 0.15, 1],
    [NAP_SECONDS, 1],
  ]),
  shown: [
    [
      0,
      ...[
        [LEAVE, OUT],
        [PUSH, HOME],
      ].flatMap(([from, to]) => [sec(from), sec(from) + EDGE, sec(to) - EDGE, sec(to)]),
      1,
    ],
    [1, 1, 0, 0, 1, 1, 0, 0, 1, 1],
  ],
};

/** Çizelgenin bir andaki değeri. */
const valueAt = ([at, value]: Track, t: number) => {
  const i = Math.max(
    1,
    at.findIndex((x) => x >= t - 1e-9),
  );
  return value[i - 1] + ((value[i] - value[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1]);
};
/** Boynun sıçrama resmindeki yeri, resmin döndüğü noktaya göre; o nokta ile başın ortası arası. */
const NECK = { x: -28, y: -19 };
const HEAD_ABOVE = 13;
/** Sıçrayan gövde hep başın ardındadır: eğim ne olursa olsun boyun başın altında kalır. `side` -1 sola bakar. */
const flight = (from: number, to: number, side: 1 | -1, tilts: [number, number][]) => {
  const tilt = plan([[0, tilts[0][1]], ...tilts, [NAP_SECONDS, tilts[tilts.length - 1][1]]]);
  const count = 16;
  const at = Array.from({ length: count + 1 }, (_, i) => sec(from + ((to - from) * i) / count));
  const neck = at.map((t) => {
    const a = (valueAt(tilt, t) * Math.PI) / 180;
    const nx = NECK.x * Math.cos(a) - NECK.y * Math.sin(a);
    const ny = NECK.x * Math.sin(a) + NECK.y * Math.cos(a);
    return [valueAt(NAP_HEAD.x, t) - side * nx, valueAt(NAP_HEAD.y, t) - HEAD_ABOVE - ny];
  });
  const hold = (axis: 0 | 1): Track => [
    [0, ...at, 1],
    [neck[0][axis], ...neck.map((n) => n[axis]), neck[count][axis]],
  ];
  return {
    x: hold(0),
    y: hold(1),
    tilt,
    shown: [
      [0, sec(from) - EDGE, sec(from), sec(to), sec(to) + EDGE, 1],
      [0, 0, 1, 1, 0, 0],
    ] as Track,
    side,
  };
};
export const LEAPS = [
  flight(LEAP_IN, IN, -1, [
    [LEAP_IN, 12],
    [5.55, 2],
    [5.85, -14],
    [IN, 0],
  ]),
  // Kutunun içinden: önce dik, arka ayakları dipte; kenarı aşınca yataylaşır.
  flight(LEAP_OUT, OUT, -1, [
    [LEAP_OUT, 50],
    [14.9, 34],
    [15.15, -4],
    [OUT, -18],
  ]),
];

/** Yürüyen gövde: iki adım resmi sırayla görünür, başın peşinden gider. `stop` anında durur, son adımda bekler. */
const stroll = (from: number, to: number, side: 1 | -1, stop = to) => {
  const count = Math.round((stop - from) / STEP);
  const shown = (odd: number): Track => {
    const track: Track = [[0], [0]];
    for (let i = 0; i < count; i++) {
      if (i % 2 !== odd) continue;
      const start = sec(from + ((stop - from) * i) / count);
      const end = sec(i === count - 1 ? to : from + ((stop - from) * (i + 1)) / count);
      track[0].push(start - EDGE, start, end, end + EDGE);
      track[1].push(0, 1, 1, 0);
    }
    return [
      [...track[0], 1],
      [...track[1], 0],
    ];
  };
  const x = NAP_HEAD.x[0]
    .map((t, i) => [t, NAP_HEAD.x[1][i] + 28 * side])
    .filter(([t]) => t >= sec(from) - 1e-6 && t <= sec(to) + 1e-6);
  return {
    x: [
      [0, ...x.map(([t]) => t), 1],
      [x[0][1], ...x.map(([, v]) => v), x[x.length - 1][1]],
    ] as Track,
    steps: [shown(0), shown(1)],
    side,
  };
};
export const WALKS = [stroll(LEAVE, RETURN, 1), stroll(RETURN, LEAP_IN, -1, ARRIVE), stroll(PUSH, HOME, 1)];

/** Kutuda kıvrılan sırtı: soluk alır, uyanınca yükselip alçalır, atlamadan önce doğrulur. */
export const CURLED: { tall: Track; shown: Track } = {
  tall: plan([
    [0, 0.95],
    [IN, 0.95],
    [6.3, 1.02],
    ...breathing.map(([t], i): [number, number] => [t, i % 2 ? 1.16 : 1.1]),
    [12.9, 1.3],
    [13.6, 1.15],
    [14.25, 1.05],
    [LEAP_OUT, 1.45],
    [NAP_SECONDS, 1.45],
  ]),
  shown: [
    [0, sec(IN) - EDGE, sec(IN), sec(LEAP_OUT), sec(LEAP_OUT) + EDGE, 1],
    [0, 0, 1, 1, 0, 0],
  ],
};
/** Kenardan sarkan pati ve kuyruk: yerleşince çıkar, sıçramadan önce çekilir. */
export const DRAPED: Track = plan([
  [0, 0],
  [6.3, 0],
  [6.8, 1],
  [14, 1],
  [14.35, 0],
  [NAP_SECONDS, 0],
]);

const carried = plan([
  [0, -10],
  [RETURN, -10],
  ...bob(RETURN + 0.1, ARRIVE).map(([t, y]): [number, number] => [t, y - 29]),
  [4.85, 0],
]);
const falling = fall(sec(DROP), sec(GONE), 215);
/**
 * Kutu Momo'nun ağzında gelir, yere bırakılır, o içindeyken pek ezilmez. Çıkınca Momo onu önünde iterek kenara getirir;
 * kutu orada sallanır, patisi değince devrilip düşer.
 */
export const CARTON: { x: Track; y: Track; tilt: Track; tall: Track; shown: Track } = {
  x: plan([
    [0, AWAY + HELD],
    [RETURN, AWAY + HELD],
    [ARRIVE, BOX_AT],
    [PUSH, BOX_AT],
    [HOME, BRINK + 2],
    [HOME + 0.18, BRINK],
    [TAP, BRINK],
    [DROP, BRINK - 6],
    [GONE, BRINK - 28],
    [NAP_SECONDS, BRINK - 28],
  ]),
  y: [
    [...carried[0], ...falling[0].slice(1)],
    [...carried[1], ...falling[1].slice(1)],
  ],
  tilt: plan([
    [0, 5],
    [ARRIVE, 5],
    [4.85, 0],
    [HOME, 0],
    [HOME + 0.18, -7],
    [HOME + 0.38, 2],
    [HOME + 0.58, -3],
    [TAP, -2],
    [DROP, -16],
    [GONE, -120],
    [NAP_SECONDS, -120],
  ]),
  tall: plan([
    [0, 1],
    [IN - 0.1, 1],
    [6.2, 0.95],
    [6.5, 1],
    [14.3, 1],
    [LEAP_OUT, 0.97],
    [14.9, 1],
    [NAP_SECONDS, 1],
  ]),
  shown: [
    [0, sec(RETURN) - EDGE, sec(RETURN), sec(GONE) - 0.004, sec(GONE), 1],
    [0, 0, 1, 1, 0, 0],
  ],
};
/** Yüzü (lib/momo-face.ts, momo-eyes.tsx): uyuduğu ve esnediği aralık, gözlerinin gittiği yer. */
export const DOZES = [6.35, 12.35].map(sec);
export const YAWNS = [12.25, 12.75, 13.2, 13.4].map(sec);
export const NAP_LOOK: { x: Track; y: Track } = (() => {
  const points: [second: number, x: number, y: number][] = [
    [0, -110, -40],
    [2.3, -110, -40],
    [RETURN, 110, -50],
    [15.3, 110, -50],
    [15.9, -95, -20],
    [TAP, -95, -20],
    [DROP, -110, -10],
    [GONE, -115, 120],
    [NAP_SECONDS, -115, 120],
  ];
  const at = points.map(([t]) => sec(t));
  return { x: [at, points.map((p) => p[1])], y: [at, points.map((p) => p[2])] };
})();
/** Uykudaki z'lerin çıktığı anlar: kutuda ve gece (orada dalga boyunca döner). */
export const NAP_SNORES = [6.9, 8.4, 9.9].map(sec);
export const NIGHT_SNORES = [0.05, 0.38, 0.7];

/** Gece kıvrılıp yatarken başın gideceği yer. */
export const LIE_HEAD = { x: -20, y: 47, tilt: -16, scale: 0.82 };
export const LIE_MS = 650;
