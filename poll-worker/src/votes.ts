import { type Mode, MODES } from "./options.ts";

export interface Vote {
  voter: string;
  gece: string | null;
  gunduz: string | null;
}
export type Results = Record<Mode, Record<string, number>> & { toplam: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Gelen oyu doğrular; en az bir modda geçerli bir seçim olmalı. */
export function parseVote(x: unknown): Vote | null {
  if (!x || typeof x !== "object") return null;
  const v = x as Record<string, unknown>;
  if (typeof v.voter !== "string" || !UUID.test(v.voter)) return null;
  const out: Vote = { voter: v.voter, gece: null, gunduz: null };
  for (const m of MODES) {
    const c = v[m.id] ?? null;
    if (c === null) continue;
    if (!m.options.some((o) => o.key === c)) return null;
    out[m.id] = c as string;
  }
  return out.gece || out.gunduz ? out : null;
}

export function tally(rows: { gece: string | null; gunduz: string | null; n: number }[]): Results {
  const zero = (id: Mode) => Object.fromEntries(MODES.find((m) => m.id === id)!.options.map((o) => [o.key, 0]));
  const r: Results = { gece: zero("gece"), gunduz: zero("gunduz"), toplam: 0 };
  for (const row of rows) {
    r.toplam += row.n;
    if (row.gece) r.gece[row.gece] += row.n;
    if (row.gunduz) r.gunduz[row.gunduz] += row.n;
  }
  return r;
}

/** Saatte bir adresten en çok `max` istek. Yalnızca bellekte; adres hiçbir yere yazılmaz. */
export function createLimiter(max: number, windowMs = 3_600_000) {
  let start = 0;
  let seen = new Map<string, number>();
  return (key: string, now: number): boolean => {
    if (now - start > windowMs) {
      start = now;
      seen = new Map();
    }
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n <= max;
  };
}
