/**
 * Reels sırası: aynı yapımın videoları (fragman, kesitler, sahneler) arka arkaya gelmesin. Sunucu bunları ayrı
 * listelerden sırayla karıştırdığı için aynı yapım 2–3 video arayla tekrar ediyordu (Jumanji: 1., 10., 14.).
 * - Bir sayfada bir yapımdan en fazla `perTitle` video (ilk gelen kalır: fragman önce).
 * - Aynı yapımın iki videosu arasında en az `gap` başka öğe; uygun öğe kalmazsa sıradaki yine de konur (sayfa sonu).
 */
export function spreadByTitle<T extends { mediaId: string }>(list: T[], gap = 6, perTitle = 2): T[] {
  const counts = new Map<string, number>();
  const pool = list.filter((r) => {
    const n = (counts.get(r.mediaId) ?? 0) + 1;
    counts.set(r.mediaId, n);
    return n <= perTitle;
  });
  const out: T[] = [];
  const lastAt = new Map<string, number>();
  while (pool.length) {
    let i = pool.findIndex((r) => {
      const at = lastAt.get(r.mediaId);
      return at === undefined || out.length - at > gap;
    });
    if (i < 0) i = 0;
    const [r] = pool.splice(i, 1);
    lastAt.set(r.mediaId, out.length);
    out.push(r);
  }
  return out;
}

export type FlaggedScene = { key: string; name: string; views?: number; vertical?: boolean };

/**
 * Kısa sahneler havuzu (dikey akış): önbellekte sahnesi olan yapımlar sayfalara bölünür (sayfa başına `perPage`
 * yapım); her yapımdan dikey olduğu bilinen ilk `perTitle` sahne. `more`: sonraki sayfada yapım var mı.
 */
export function pickShorts<T extends { id: string; vids: FlaggedScene[] }>(
  rows: T[],
  page: number,
  pageCount: number,
  perPage: number,
  perTitle = 2,
): { picks: { row: T; vid: FlaggedScene }[]; more: boolean } {
  const titles = rows.slice(page * perPage, (page + pageCount) * perPage);
  const picks = titles.flatMap((row) => row.vids.filter((v) => v.vertical).slice(0, perTitle).map((vid) => ({ row, vid })));
  return { picks, more: rows.length > (page + pageCount) * perPage };
}

/** Dikeyliği bilinmeyen sahneler (önbelleğe bayrak yazılmamış). */
export const unflagged = (vids: FlaggedScene[]) => vids.filter((v) => v.vertical === undefined);
