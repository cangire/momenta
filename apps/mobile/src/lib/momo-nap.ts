import { fall, type Track } from "@/lib/momo-gesture";
import { bob, EDGE, NAP_SECONDS, plan, sec, STEP, valueAt } from "@/lib/momo-plan";

/**
 * Kutu jestinin çizelgesi. Momo kenara yürür, ağzını ekranın dışına uzatıp kutuyu alır,
 * geri geri yürüyüp bırakır, oturur, içine girip uyur; uyanınca
 * içinden çıkıp kutuyu iterek yerine döner ve düşürür. Baş hep aynı baştır, yalnızca yeri değişir; gövde duruşa göre
 * değişir. Gelen gövde tam görünmeden giden silinmez: arada saydam kare kalmaz.
 */
/** Kenara yürür, kutuyu ağzıyla alır, geri geri getirir, bırakıp biraz daha çekilir ve oturur. */
export const LEAVE = 0.45;
const EDGE_AT = 1.75;
const RETURN = 2.35;
const ARRIVE = 4.15;
const LET_GO = 4.55;
export const SAT = 4.95;
export const LEAP_IN = 5.85;
const IN = 6.65;
export const LEAP_OUT = 14.6;
export const OUT = 15.4;
export const PUSH = 16;
export const HOME = 17.3;
/** Patisiyle dokunduğu ve kutunun düştüğü an. */
export const TAP = 18.21;
const DROP = 18.46;
const GONE = 19.28;
/** Kutu düşünce geri geri yerine döner. */
export const AWAY = 19.7;
export const BACK = 20.4;

/** Yerler (tuval birimi): kenarda (yalnızca yüzü dışarıda), kutu, kutunun yanı, çubuğun kenarı, itince durduğu yer. */
const REACH = -163;
export const BOX_AT = -53;
/** Kutunun kendi kenarını dişler; kenar, yana dönük ağzının içindedir: kutunun ortası başından bu kadar öndedir. */
export const HELD = -83;
const LANDED = 29;
const BRINK = -117;
const SPOT = -35;

const breathing: [number, number][] = [7.2, 8.2, 9.2, 10.2, 11.2, 12.2].map((t, i) => [t, i % 2 ? 24 : 26]);

/** Başın yeri (oturduğu yere göre, tuval birimi), eğimi (derece) ve boyu. */
export const NAP_HEAD: { x: Track; y: Track; tilt: Track; scale: Track } = {
  x: plan([
    [0, 0],
    [LEAVE, 0],
    [EDGE_AT, REACH],
    [RETURN, REACH],
    [ARRIVE, BOX_AT - HELD],
    [LET_GO, BOX_AT - HELD],
    [SAT, LANDED],
    [LEAP_IN, LANDED],
    [6.45, BOX_AT - 40],
    [IN, BOX_AT - 40],
    [7.2, BOX_AT - 8],
    [12.2, BOX_AT - 8],
    [12.7, BOX_AT],
    [14.2, BOX_AT],
    [LEAP_OUT, BOX_AT + 16],
    [OUT, LANDED],
    [PUSH, LANDED],
    [HOME, SPOT],
    [AWAY, SPOT],
    [BACK, 0],
    [NAP_SECONDS, 0],
  ]),
  y: plan([
    [0, 0],
    [0.2, 0],
    ...bob(LEAVE, EDGE_AT),
    // Eğilip kutuyu kapar.
    [2, 33],
    [2.2, 19],
    ...bob(RETURN, ARRIVE),
    // Yere bırakır, iki adım çekilip oturur; sonra çömelip atlar.
    [4.4, 24],
    [LET_GO, 19],
    ...bob(LET_GO + 0.07, SAT - 0.03),
    [SAT + 0.18, 0],
    [5.6, 0],
    [LEAP_IN, 15],
    [6.15, -22],
    [6.4, -4],
    [IN, 20],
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
    [AWAY - 0.2, 0],
    ...bob(AWAY, BACK - 0.05),
    [BACK + 0.15, 0],
    [NAP_SECONDS, 0],
  ]),
  tilt: plan([
    [0, 0],
    [0.2, 0],
    [LEAVE, -4],
    [EDGE_AT, -4],
    [2, -11],
    [RETURN, -5],
    [ARRIVE, -5],
    [4.4, -10],
    [LET_GO, -4],
    [SAT, -3],
    [SAT + 0.25, -8],
    [5.6, -8],
    [LEAP_IN, 5],
    [6.15, 4],
    [IN, -10],
    [7.2, -21],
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
    [AWAY, -4],
    [BACK, -4],
    [BACK + 0.2, 0],
    [NAP_SECONDS, 0],
  ]),
  scale: plan([
    [0, 1],
    [6.15, 1],
    [7.2, 0.9],
    [12.2, 0.9],
    [12.8, 0.95],
    [14.2, 0.95],
    [LEAP_OUT, 1],
    [NAP_SECONDS, 1],
  ]),
};

/** Oturan gövde: yürürken, sıçrarken ve kutudayken görünmez, öncesinde ve sonrasında ezilip doğrulur. */
export const SITTER: { x: Track; tall: Track; shown: Track } = {
  x: plan([
    [0, 0],
    [LEAVE, 0],
    [4, LANDED],
    [PUSH, LANDED],
    [HOME, SPOT],
    [AWAY, SPOT],
    [BACK, 0],
    [NAP_SECONDS, 0],
  ]),
  tall: plan([
    [0, 1],
    [0.2, 1],
    [LEAVE, 0.74],
    [SAT, 0.76],
    [SAT + 0.18, 1],
    [5.6, 1],
    [LEAP_IN, 0.74],
    [OUT, 0.8],
    [15.6, 0.76],
    [15.8, 1],
    [PUSH, 0.8],
    [HOME, 0.8],
    [HOME + 0.15, 1],
    [AWAY - 0.2, 1],
    [AWAY, 0.8],
    [BACK, 0.8],
    [BACK + 0.15, 1],
    [NAP_SECONDS, 1],
  ]),
  shown: [
    [
      0,
      ...[
        [LEAVE, SAT],
        [LEAP_IN, OUT],
        [PUSH, HOME],
        [AWAY, BACK],
      ].flatMap(([from, to]) => [sec(from), sec(from) + EDGE, sec(to) - EDGE, sec(to)]),
      1,
    ],
    [1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1],
  ],
};

/** Boynun sıçrama resmindeki yeri, resmin döndüğü noktaya göre; o nokta ile başın ortası arası. */
const NECK = { x: -28, y: -19 };
const HEAD_ABOVE = 13;
/** Sıçrayan gövde hep başın ardındadır: eğim ne olursa olsun boyun başın altında kalır. `side` -1 sola bakar. */
const flight = (from: number, to: number, side: 1 | -1, tilts: [number, number][], fit: [number, number][] = []) => {
  const tilt = plan([[0, tilts[0][1]], ...tilts, [NAP_SECONDS, tilts[tilts.length - 1][1]]]);
  // Kutuya sığsın diye küçülür (boynundan).
  const scale = plan([[0, 1], ...fit, [NAP_SECONDS, fit.length ? fit[fit.length - 1][1] : 1]]);
  const count = 16;
  const at = Array.from({ length: count + 1 }, (_, i) => sec(from + ((to - from) * i) / count));
  const neck = at.map((t) => {
    const a = (valueAt(tilt, t) * Math.PI) / 180;
    const nx = NECK.x * Math.cos(a) - NECK.y * Math.sin(a);
    const ny = NECK.x * Math.sin(a) + NECK.y * Math.cos(a);
    const k = valueAt(scale, t);
    return [valueAt(NAP_HEAD.x, t) - side * nx * k, valueAt(NAP_HEAD.y, t) - HEAD_ABOVE - ny * k];
  });
  const hold = (axis: 0 | 1): Track => [
    [0, ...at, 1],
    [neck[0][axis], ...neck.map((n) => n[axis]), neck[count][axis]],
  ];
  return {
    x: hold(0),
    y: hold(1),
    tilt,
    scale,
    shown: [
      [0, sec(from) - EDGE, sec(from), sec(to), sec(to) + (fit.length ? 0.006 : EDGE), 1],
      [0, 0, 1, 1, 0, 0],
    ] as Track,
    side,
  };
};
export const LEAPS = [
  // Kutunun dibine inince kuyruğu bir anda değil, yumuşakça kaybolur.
  flight(
    LEAP_IN,
    IN,
    1,
    [
      [LEAP_IN, 12],
      [6.15, 2],
      [6.4, -8],
      [IN, 14],
    ],
    [
      [6.2, 1],
      [IN, 0.74],
    ],
  ),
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
export const WALKS = [
  stroll(LEAVE, RETURN, 1, EDGE_AT),
  stroll(RETURN, LET_GO, 1, ARRIVE),
  stroll(LET_GO, SAT, 1),
  stroll(PUSH, HOME, 1),
  stroll(AWAY, BACK, 1),
];

/** Kutuda kıvrılan sırtı: soluk alır, uyanınca yükselip alçalır, atlamadan önce doğrulur. */
export const CURLED: { tall: Track; shown: Track } = {
  tall: plan([
    [0, 0.95],
    [IN, 0.95],
    [6.9, 1.02],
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
  [6.95, 0],
  [7.45, 1],
  [14, 1],
  [14.35, 0],
  [NAP_SECONDS, 0],
]);

const carried = plan([
  [0, -10],
  [RETURN, -10],
  ...bob(RETURN + 0.01, ARRIVE).map(([t, y]): [number, number] => [t, y - 24]),
  [4.4, 0],
]);
const falling = fall(sec(DROP), sec(GONE), 215);
/**
 * Kutu Momo'nun ağzında gelir, yere bırakılır, o içindeyken pek ezilmez. Çıkınca Momo onu önünde iterek kenara getirir;
 * kutu orada sallanır, patisi değince devrilip düşer.
 */
export const CARTON: { x: Track; y: Track; tilt: Track; tall: Track; shown: Track } = {
  x: plan([
    [0, REACH + HELD],
    [RETURN, REACH + HELD],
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
    [0, -4],
    [ARRIVE, -4],
    [4.4, 0],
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
    [6.8, 0.95],
    [7.1, 1],
    [14.3, 1],
    [LEAP_OUT, 0.97],
    [14.9, 1],
    [NAP_SECONDS, 1],
  ]),
  shown: [
    [0, sec(1), sec(1) + EDGE, sec(GONE) - 0.004, sec(GONE), 1],
    [0, 0, 1, 1, 0, 0],
  ],
};
/** Gözlerinin gittiği yer (momo-eyes.tsx). */
export const NAP_LOOK: { x: Track; y: Track } = (() => {
  const points: [second: number, x: number, y: number][] = [
    [0, -110, -40],
    [6.95, -110, -40],
    [8, 110, -50],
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
