import { smooth, type Track } from "@/lib/momo-gesture";

/**
 * Minderde hamur yoğurma jestinin çizelgesi (0 → 1): altında minder kabarır, Momo onunla yükselir, patilerini sırayla
 * basar, minder söner. Ölçüler tuval birimi (scripts/momo-kedi.mjs).
 */
const COUNT = 10;
const FIRST = 0.21;
const EVERY = 0.065;
/** Basışların en derin anları; tek sıradakiler öbür patinin. */
export const PRESSES = Array.from({ length: COUNT }, (_, i) => ({ at: FIRST + i * EVERY, other: i % 2 === 1 }));
const RISEN = 0.13;
const SINKS = 0.88;
const FLAT = 0.96;
const times = PRESSES.map((p) => p.at);

/** Bir patinin basışları boyunca açılıp kapanan değer: `lead` önce başlar, tam açılır, `stay` kadar durur, silinir. */
const pulse = (other: boolean, lead: number, stay: number, fade: number): Track => {
  const own = PRESSES.filter((p) => p.other === other);
  return [
    [0, ...own.flatMap(({ at }) => [at - lead, at, at + stay, at + stay + fade]), 1],
    [0, ...own.flatMap(() => [0, 1, 1, 0]), 0],
  ];
};
/** Basınca tırnak uçları çıkar, kalkarken çekilir. */
export const claws = (other: boolean) => pulse(other, 0.022, 0.016, 0.016);
/** Tırnakların minderde bıraktığı iz: pati kalkınca görünür, aynı pati yeniden basmadan silinir. */
export const pricks = (other: boolean) => pulse(other, 0.004, 0.05, 0.045);

/** Minderin üstünde ne kadar yüksekte oturduğu: her basışta biraz iner. */
export const PERCH: Track = smooth([
  [0, 0.04, 0.1, RISEN, ...times.flatMap((t) => [t, t + EVERY / 2]), SINKS, FLAT, 1],
  [0, 0, -16, -14, ...times.flatMap(() => [-12.5, -14]), -14, 0, 0],
]);
export const CUSHION: { tall: Track; wide: Track; tilt: Track; shown: Track } = {
  /** Basınca çöker, tırnaklar takıldığından pati kalkarken biraz çekilir. */
  tall: smooth([
    [0, 0.04, 0.1, RISEN, ...times.flatMap((t) => [t, t + EVERY / 2]), SINKS, FLAT, 1],
    [0.05, 0.05, 1.12, 1, ...times.flatMap(() => [0.86, 1.07]), 1, 0.05, 0.05],
  ]),
  wide: smooth([
    [0, 0.04, 0.1, RISEN, SINKS, FLAT, 1],
    [0.6, 0.6, 0.96, 1, 1, 0.6, 0.6],
  ]),
  /** Basılan yana yatar (derece). */
  tilt: smooth([
    [0, RISEN, ...times, SINKS, 1],
    [0, 0, ...PRESSES.map((p) => (p.other ? 2.6 : -2.6)), 0, 0],
  ]),
  shown: [
    [0, 0.04, 0.045, FLAT - 0.005, FLAT, 1],
    [0, 0, 1, 1, 0, 0],
  ],
};
