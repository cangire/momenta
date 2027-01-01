import type { MomoAsk } from "./momo-line.ts";

/** Çok uzun eserde Momo bu kadar bölümde bir konuşur (uygulamadaki LONG_STEP ile aynı). */
const LONG_STEP = 250;

export interface LibraryPlace {
  status: string;
  progress_season: number | null;
  progress_episode: number | null;
}

/**
 * Kişi istediği ana gerçekten geldi mi? Kütüphanesinde olmayan eser, izlemediği ya da var olmayan sezon için cümle
 * istenip yapay zekâya boşuna para harcatılmasın.
 */
export function reached(ask: Pick<MomoAsk, "kind" | "season">, row: LibraryPlace | null, seasons: unknown): boolean {
  if (!row) return false;
  if (ask.kind !== "progress") return row.status === ask.kind;
  if (row.status === "planned") return false;
  const counts = Array.isArray(seasons) ? seasons.map(Number) : [];
  const at = { season: row.progress_season ?? 1, episode: row.progress_episode ?? 0 };
  if (ask.season) {
    const count = counts[ask.season - 1];
    return count > 0 && (at.season > ask.season || (at.season === ask.season && at.episode >= count));
  }
  return counts.slice(0, at.season - 1).reduce((sum, n) => sum + n, 0) + at.episode >= LONG_STEP;
}
