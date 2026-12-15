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
