import { smooth, type Track } from "@/lib/momo-gesture";

/** Kutu jestinin uzunluğu (lib/momo-nap.ts). */
export const NAP_SECONDS = 21;
/** Saniyeyi jestin 0 → 1 ilerleyişine çevirir. */
export const sec = (t: number) => t / NAP_SECONDS;
/** Saniye ile yazılmış yumuşak çizelge. */
export const plan = (points: [second: number, value: number][]): Track =>
  smooth([points.map(([t]) => sec(t)), points.map(([, v]) => v)]);

/** Gövdeler bu kadar üst üste gelir (4 ms): daha uzunu telefonda çift bacak gibi görünür. */
export const EDGE = 0.0002;
/** Çizelgenin bir andaki değeri. */
export const valueAt = ([at, value]: Track, t: number) => {
  const i = Math.max(
    1,
    at.findIndex((x) => x >= t - 1e-9),
  );
  return value[i - 1] + ((value[i] - value[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1]);
};

/** Bir adımın süresi (saniye). */
export const STEP = 0.14;
/** Yürürken baş alçalır, her adımda biraz oynar. */
export const bob = (from: number, to: number): [number, number][] => {
  const count = Math.round((to - from) / STEP);
  return Array.from({ length: count + 1 }, (_, i) => [from + ((to - from) * i) / count, i % 2 ? 20.5 : 18]);
};

/** Uykudaki z'lerin kutudayken çıktığı anlar. */
export const NAP_SNORES = [7.5, 8.8, 10.1].map(sec);
/** Kutuda uyuduğu ve esnediği aralık (lib/momo-face.ts). */
export const DOZES = [6.95, 12.35].map(sec);
export const YAWNS = [12.25, 12.75, 13.2, 13.4].map(sec);

/** Kutunun kenarını dişlediği süre: ekranın dışında tutar, yere değince bırakır. */
export const BITES: Track = [
  [0, sec(2), sec(2) + EDGE, sec(4.46), sec(4.46) + EDGE, 1],
  [0, 0, 1, 1, 0, 0],
];
