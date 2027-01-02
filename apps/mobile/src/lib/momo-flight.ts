import { smooth, type Track } from "@/lib/momo-gesture";

/** Hapşırdığı an: kelebek o an uçar, zerreler saçılır (momo-nose.tsx). */
export const SNEEZE = 0.845;
/** Kelebeğin yolu (tuval birimi, scripts/momo-kedi.mjs): iki kez elinden kaçar, burnuna konar (baş kalkınca onunla kalkar), hapşırınca savrulur. */
const PERCH = 0.619;
const FLIGHT_AT = [
  0,
  0.083,
  0.149,
  0.215,
  0.273,
  0.322,
  0.38,
  0.446,
  0.496,
  0.553,
  PERCH,
  0.7,
  0.76,
  0.8,
  0.835,
  SNEEZE,
  0.875,
  0.93,
  1,
];
export const FLIGHT: { x: Track; y: Track } = {
  x: [FLIGHT_AT, [-98, -64, -76, -64, -64, -88, -72, -70, -34, 14, 0, 0, 0.5, 1.5, 3.5, 2, -34, -66, -98]],
  y: [
    FLIGHT_AT,
    [-128, -104, -82, -74, -66, -98, -94, -70, -132, -112, -71, -71, -73, -75, -81, -76, -112, -118, -140],
  ],
};
/** Kanat çırpma: uçarken hızlı, burnunda dururken ağır. */
export const FLAP: Track = [[0], [1]];
for (let at = 0, open = false; at < 1; open = !open) {
  at = Math.min(1, at + (at > PERCH && at < SNEEZE - 0.02 ? 0.028 : 0.0103));
  FLAP[0].push(at);
  FLAP[1].push(open ? 1 : 0.3);
}
/** Göz (x'i ±17, y'si -77) kendi yerinden yoldaki noktaya bakar; göz bebeği en çok `reach` birim kayar. Burnundakine şaşı bakar. */
export function gaze(eye: number, path: { x: Track; y: Track }, reach = 2.7): { x: Track; y: Track } {
  const [at, x] = smooth(path.x);
  const y = smooth(path.y)[1];
  const look = at.map((t, i) => {
    const [dx, dy] = [x[i] - eye, y[i] + 77];
    // Başta ve sonda düz bakar.
    const on = (Math.min(1, t / 0.08, (1 - t) / 0.05) * reach) / (Math.hypot(dx, dy) || 1);
    return [dx * on, dy * on];
  });
  return { x: [at, look.map((l) => l[0])], y: [at, look.map((l) => l[1])] };
}
