// Kullanıcının seçtiği türlerden öneri (user_genres): kütüphanesi henüz boş ya da çok az olan yeni kullanıcı için.

export interface GenrePick {
  type: string;
  genre: string;
}

const ADULT = new Set(["Yetişkin", "Erotik", "Erotica", "Ecchi", "Hentai"]);

/**
 * Popülerliğe göre sıralı satırlardan her türe sırayla bir tane alır: tek bir tür (ör. Aksiyon) listeyi doldurmasın.
 * Yetişkin etiketliler ve görseli olmayanlar alınmaz.
 */
export function spreadByGenre<T extends { id: string; genres: string[] | null; poster_url: string | null }>(
  rows: T[],
  genres: string[],
  limit: number,
): { row: T; genre: string }[] {
  const usable = rows.filter((r) => r.poster_url && !(r.genres ?? []).some((g) => ADULT.has(g)));
  const used = new Set<string>();
  const out: { row: T; genre: string }[] = [];
  let added = true;
  while (added && out.length < limit) {
    added = false;
    for (const genre of genres) {
      const row = usable.find((r) => !used.has(r.id) && (r.genres ?? []).includes(genre));
      if (!row) continue;
      used.add(row.id);
      out.push({ row, genre });
      added = true;
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** İki listeyi sırayla karıştırır; aynı içerik bir kez (ilk listedeki gerekçesiyle) gelir. */
export function alternate<T extends { id: string }>(a: T[], b: T[], limit: number): T[] {
  const inA = new Set(a.map((x) => x.id));
  const rest = b.filter((x) => !inA.has(x.id));
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, rest.length) && out.length < limit; i++) {
    if (a[i]) out.push(a[i]);
    if (rest[i] && out.length < limit) out.push(rest[i]);
  }
  return out;
}
