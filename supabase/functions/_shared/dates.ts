const TR_OFFSET_MS = 3 * 3600_000;

/** Bir anın Türkiye'deki günü (YYYY-MM-DD). */
export const dayTr = (at: number): string => new Date(at + TR_OFFSET_MS).toISOString().slice(0, 10);

/** Türkiye'ye göre bugün (YYYY-MM-DD). */
export const todayTr = (): string => dayTr(Date.now());
