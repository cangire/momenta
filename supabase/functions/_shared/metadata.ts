import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

// media_items.metadata yazımı. Sütun hiçbir yerde bütün olarak yazılmaz: aynı anda çalışan işlevler birbirinin alanını
// silerdi. Yalnızca değişen alanlar veritabanında birleştirilir (merge_media_metadata).

type Meta = Record<string, unknown>;

/** `before` → `after` için yazılacak ve silinecek alanlar. */
export function metadataDiff(before: Meta, after: Meta): { patch: Meta; remove: string[] } {
  const patch: Meta = {};
  for (const [k, v] of Object.entries(after)) {
    if (v !== undefined && JSON.stringify(v) !== JSON.stringify(before[k])) patch[k] = v;
  }
  return { patch, remove: Object.keys(before).filter((k) => after[k] === undefined) };
}

export async function mergeMetadata(db: SupabaseClient, id: string, patch: Meta, remove: string[] = []): Promise<void> {
  if (!Object.keys(patch).length && !remove.length) return;
  const { error } = await db.rpc("merge_media_metadata", { p_id: id, p_patch: patch, p_remove: remove });
  if (error) throw error;
}

const DAY_MS = 86_400_000;
/** Bu kadar eskiyse beklenir: fiyat ve platform bilgisi yanıltmasın (YouTube verisi de en çok 30 gün saklanır). */
const SERVE_OLD_MS = 30 * DAY_MS;

/** Süresi geçmiş ayrıntı, tazelenirken gösterilebilir mi? Hiç çekilmemişse ya da çok eskiyse hayır. */
export const canServeOld = (fetchedAt: number, now = Date.now()): boolean =>
  fetchedAt > 0 && now - fetchedAt < SERVE_OLD_MS;
