// Momenta puanı (kullanıcı puanlarının ortalaması, en az 5 oy, gizli hesaplar hariç; SQL: momenta_ratings).
// Aramada / keşifte yalnızca kaynağın puanı olmayan sonuçlara yedek olarak yazılır; içerik sayfasında ayrı alan.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

export interface MomentaRating {
  rating: number;
  votes: number;
}

/** Verilen içeriklerin Momenta puanları (eşiği geçenler). Hata olursa boş döner; puan zorunlu değil. */
// deno-lint-ignore no-explicit-any
export async function momentaRatings(db: SupabaseClient | any, ids: string[]): Promise<Map<string, MomentaRating>> {
  const out = new Map<string, MomentaRating>();
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 200);
  if (!unique.length) return out;
  try {
    const { data, error } = await db.rpc("momenta_ratings", { p_ids: unique });
    if (error) throw error;
    for (const r of (data ?? []) as { media_id: string; rating: number | string; votes: number }[]) {
      out.set(r.media_id, { rating: Number(r.rating), votes: r.votes });
    }
  } catch (e) {
    console.warn("momenta_ratings okunamadı", e);
  }
  return out;
}

interface Rated {
  id: string;
  voteAverage?: number | null;
  voteCount?: number;
}

/** Kaynağın puanı olmayan sonuçlara Momenta puanını yaz (`ratingSource: "momenta"`); kaynağınki varsa dokunma. */
export function fillMomentaRatings<T extends Rated>(
  results: T[],
  ratings: Map<string, MomentaRating>,
): (T & { ratingSource?: "momenta" })[] {
  return results.map((r) => {
    const m = ratings.get(r.id);
    if (!m || (r.voteAverage ?? 0) > 0) return r;
    return { ...r, voteAverage: m.rating, voteCount: m.votes, ratingSource: "momenta" as const } as T & {
      ratingSource: "momenta";
    };
  });
}
