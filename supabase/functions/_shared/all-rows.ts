/** Supabase tek istekte en çok bu kadar satır verir (config: max_rows); `.limit(20000)` yazmak bunu değiştirmez. */
export const PAGE_ROWS = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Sorgunun bütün satırları, 1000'er okunarak. Sayfalar arasında satır atlanmasın / yinelenmesin diye sorgu tekil bir
 * sırayla (ör. user_id, media_id) gelmeli.
 */
export async function allRows<T>(page: (from: number, to: number) => Page<T>, max = 200_000): Promise<T[]> {
  const out: T[] = [];
  while (out.length < max) {
    const { data, error } = await page(out.length, Math.min(out.length + PAGE_ROWS, max) - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_ROWS) break;
  }
  return out;
}
