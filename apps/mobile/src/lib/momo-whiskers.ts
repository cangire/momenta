import type { CatMood } from "@/lib/momo";
import { SQUINT } from "@/lib/momo-face";
import { SNEEZE } from "@/lib/momo-flight";
import { NAP_HEAD } from "@/lib/momo-nap";
import { plan } from "@/lib/momo-plan";
import { YARN_WHISKERS } from "@/lib/momo-yarn";
import { FLAT, LENGTH, type MomoGesture, MOVES, smooth, type Track } from "@/lib/momo-gesture";

export type WhiskerSide = "left" | "right";

/** Her bıyık dipten uca bu kadar eklemdir: dibi önce kalkar, ucu arkadan gelir. */
export const LINKS = 4;
/**
 * Üstten alta üç bıyık: dibi (başın ortasına göre, tuval birimi), eklem boyu, dipteki eğim ve eklem başına kıvrım (derece,
 * artı yukarı). `late`: bir öncekinden geç kalkar (ms), `strong`: kendi payı, `sway`: kendi salınımının tur sayısı ve başı.
 */
export const WHISKERS = [
  { x: 12, y: 15, length: 10, rise: 15, curl: -3.5, late: 0, strong: 1, sway: [2, 0] },
  { x: 13, y: 18.5, length: 10, rise: 2, curl: -1.8, late: 55, strong: 0.72, sway: [3, 2.1] },
  { x: 12, y: 22, length: 9.6, rise: -9, curl: -3, late: 120, strong: 0.9, sway: [2, 4] },
] as const;
/** Her eklem bir öncekinden bu kadar geç kalır (ms); uca doğru daha çok savrulur. */
const LAG_MS = 48;
const REACH = [0.75, 1, 1.3, 1.65];
/** Hep süren hafif salınım (ucunda, derece). */
export const SWAY = 3.5;

/** Bir turun süresi. */
export const ROUND: Record<CatMood, number> = { idle: 9000, happy: 5000, sleep: 14000, cross: 9000 };
/** Seğirme: [ms, hangi yan, hangi bıyıklar, derece]. Bazen hepsi, bazen teki oynar; iki yan hep aynı anda değildir. */
type Flick = [ms: number, side: WhiskerSide | "both", which: number[], degrees: number];
const ALL = [0, 1, 2];
const AWAKE: Flick[] = [
  [500, "both", ALL, 15],
  [1700, "right", [0], 13],
  [2500, "left", [2, 1], 12],
  [3500, "left", ALL, 14],
  [4250, "right", [1, 2], 12],
];
const FLICKS: Record<CatMood, Flick[]> = {
  idle: [...AWAKE, [6300, "right", ALL, 15], [7100, "left", [0], 13], [8000, "both", [0, 1], 11]],
  happy: AWAKE,
  sleep: [
    [5000, "right", [0, 1], 7],
    [9500, "left", [1], 6],
  ],
  cross: [[3000, "both", ALL, 8]],
};
/** Seğirmenin yayı: kalkar, geri savrulur, sönerek durur. */
const SPRING: [ms: number, part: number][] = [
  [0, 0],
  [85, 1],
  [190, -0.45],
  [300, 0.35],
  [420, -0.12],
  [540, 0],
];
/** Kızınca her eklem bu kadar aşağı, geriye yatar: toplamı 26 derece. */
export const PINNED = [-11, -6, -5, -4];

const read = ([at, value]: Track, t: number) => {
  if (t <= at[0]) return value[0];
  const i = at.findIndex((a) => a >= t);
  if (i < 0) return value[value.length - 1];
  return value[i - 1] + ((value[i] - value[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1]);
};
/** İki bitişik eklemin yönü arasındaki fark: eklemler iç içedir, her biri bir öncekinin üstüne eklenir. */
function bend(root: Track, link: number, late: number, lag: number, extra?: (t: number) => number): Track {
  const own = late + link * lag;
  const before = own - lag;
  const points = new Set([0, 1]);
  for (const t of root[0]) for (const d of link ? [own, before] : [own]) if (t + d > 0 && t + d < 1) points.add(t + d);
  if (extra) for (let i = 1; i < 40; i++) points.add(i / 40);
  const at = [...points].sort((a, b) => a - b);
  const aim = (t: number) =>
    read(root, t - own) * REACH[link] - (link ? read(root, t - before) * REACH[link - 1] : 0) + (extra?.(t) ?? 0);
  // Baş ve son düz kalır: tur başa sarınca, jest bitince sıçramasın.
  return [at, at.map((t) => (t === 1 && !extra ? 0 : aim(t)))];
}

/** Çizelge bir kez hesaplanıp saklanır: kedi her çizildiğinde 48 tanesi yeniden hesaplanmasın. */
function once<A extends unknown[]>(make: (...args: A) => Track): (...args: A) => Track {
  const made = new Map<string, Track>();
  return (...args) => {
    const key = args.join();
    const track = made.get(key) ?? make(...args);
    made.set(key, track);
    return track;
  };
}

/** Kendi kendine: seğirmeler ve hep süren hafif salınım. */
export const idleBend = once((mood: CatMood, side: WhiskerSide, w: number, link: number): Track => {
  const { late, strong, sway } = WHISKERS[w];
  const round = ROUND[mood];
  const flicks = FLICKS[mood].filter(([, where, which]) => (where === "both" || where === side) && which.includes(w));
  const root: Track = [[0], [0]];
  for (const [start, , , degrees] of flicks)
    for (const [ms, part] of SPRING) {
      root[0].push((start + ms) / round);
      root[1].push(part * degrees * strong);
    }
  root[0].push(1);
  root[1].push(0);
  const calm = mood === "sleep" ? 0.5 : 1;
  const shift = sway[1] + (side === "left" ? 1.3 : 0);
  const float = (t: number) => ((SWAY * calm) / LINKS) * Math.sin(2 * Math.PI * sway[0] * t + shift - link * 0.6);
  return bend(smooth(root, 3), link, late / round, LAG_MS / round, float);
});

/** Ağız açıldıkça yanlara gerilir: kapalı ağzın boyu 0.1. */
const stretched = ([at, tall]: Track): Track => [at, tall.map((v) => ((v - 0.1) / 0.9) * 17)];
/** İki hareketi üst üste koyar. */
const both = (a: Track, b: Track): Track => {
  const at = [...new Set([...a[0], ...b[0]])].sort((x, y) => x - y);
  return [at, at.map((t) => read(a, t) + read(b, t))];
};
/** Kutuda uyurken iki kez rüya görür gibi seğirir; uyanınca silkelenirken titreyip yerine oturur (saniye, derece). */
const WAKE = plan([
  [0, 0],
  [8.4, 0],
  [8.5, 7],
  [8.62, 0],
  [10.6, 0],
  [10.7, 6],
  [10.82, 0],
  ...Array.from({ length: 9 }, (_, i): [number, number] => [13.3 + i * 0.1, i % 2 ? (i < 6 ? 13 : 8) : -3]),
  [14.25, 0],
  [21, 0],
]);
/** Koklarken her çekişte kalkıp iner; aralarda titrer. */
const sniffs = (times: number[], half: number, degrees: number): Track => {
  const steps = times.flatMap((t): [number, number][] => [
    [t - half, 0],
    [t - half / 3, degrees],
    [t + half / 3, degrees * 0.2],
    [t + half * 0.7, degrees * 0.75],
    [t + half, 0],
  ]);
  return [
    [0, ...steps.map(([t]) => t), 1],
    [0, ...steps.map(([, v]) => v), 0],
  ];
};
/** Jestte dibin yaptığı hareket: koklarken burnuyla oynar, hapşırınca savrulur, esnerken açılır. */
export const ACTS: Partial<Record<MomoGesture, Track>> = {
  sniff: smooth(sniffs([0.18, 0.26, 0.34, 0.6, 0.68, 0.76], 0.036, 16), 3),
  chase: smooth(
    [
      [0, 0.66, 0.67, 0.685, 0.7, 0.715, 0.73, SNEEZE - 0.006, SNEEZE + 0.005, SNEEZE + 0.02, SNEEZE + 0.035, 0.87, 1],
      [0, 0, 11, 0, 12, 0, 12, -8, 20, -9, 9, 0, 0],
    ],
    3,
  ),
  yawn: stretched(SQUINT.yawn!.tall),
  yarn: YARN_WHISKERS,
  box: both(stretched(SQUINT.box!.tall), WAKE),
};
/** Başı dönünce bıyıklar bu kadar geriden gelir (ms, eklem başına). */
const TRAIL_MS = 70;
const TRAIL = 0.35;

/** Jestte: ağzının ve burnunun hareketi, bir de başı eğildikçe geride kalıp yetişmesi. */
export const actBend = once((gesture: MomoGesture | null, side: WhiskerSide, w: number, link: number): Track => {
  if (!gesture) return FLAT;
  const { late, strong } = WHISKERS[w];
  const length = LENGTH[gesture];
  const own = bend(ACTS[gesture] ?? FLAT, link, (late * strong) / length, LAG_MS / length);
  const head = gesture === "box" ? NAP_HEAD.tilt : smooth(MOVES[gesture].head);
  const trail = (TRAIL_MS * (link + 1) + late / 2) / length;
  const points = new Set([...own[0], ...head[0], ...head[0].map((t) => t + trail).filter((t) => t < 1)]);
  const at = [...points].sort((a, b) => a - b);
  const way = side === "right" ? 1 : -1;
  return [at, at.map((t) => read(own, t) + (t === 1 ? 0 : way * TRAIL * (read(head, t) - read(head, t - trail))))];
});
/** Yürürken adımlarıyla hafifçe yaylanır: bir adımın süresi ve ucundaki derece. */
export const TROT_MS = 520;
export function trotBend(w: number, link: number): Track {
  const at = Array.from({ length: 13 }, (_, i) => i / 12);
  return [at, at.map((t) => 2.4 * Math.sin(2 * Math.PI * t - link * 0.8 - w * 0.9))];
}
