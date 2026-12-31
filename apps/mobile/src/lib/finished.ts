import type { MediaType } from "@momenta/shared";

import { localDayOf } from "@/lib/month-grid";
import { supabase } from "@/lib/supabase";

export interface FinishedItem {
  id: string;
  type: MediaType;
  title: string;
  posterUrl: string | null;
  /** Yerel gün, YYYY-MM-DD. */
  day: string;
}

type Row = {
  updated_at: string;
  media_items: { id: string; type: MediaType; title: string; poster_url: string | null } | null;
};

/** Ayda en fazla bu kadar kayıt okunur (toplu içe aktarma yapan kullanıcıda bile ızgara dolar). */
const LIMIT = 300;

/**
 * Kullanıcının o ay "bitti" işaretledikleri, yeniden eskiye. Kural yıl özetiyle aynı: bitiş günü kaydın son
 * değiştiği gündür (ayrı bitiş tarihi tutulmuyor).
 */
export async function finishedInMonth(userId: string, year: number, month: number): Promise<FinishedItem[]> {
  const { data, error } = await supabase
    .from("user_library")
    .select("updated_at, media_items(id, type, title, poster_url)")
    .eq("user_id", userId)
    .eq("status", "completed")
    .gte("updated_at", new Date(year, month, 1).toISOString())
    .lt("updated_at", new Date(year, month + 1, 1).toISOString())
    .order("updated_at", { ascending: false })
    .limit(LIMIT)
    .returns<Row[]>();
  if (error) throw error;
  return (data ?? []).flatMap((r) =>
    r.media_items
      ? [
          {
            id: r.media_items.id,
            type: r.media_items.type,
            title: r.media_items.title,
            posterUrl: r.media_items.poster_url,
            day: localDayOf(r.updated_at),
          },
        ]
      : [],
  );
}

/** Güne göre gruplar; hücrede kapağı olan içerik öne gelir. */
export function finishedByDay(items: FinishedItem[]): Map<string, FinishedItem[]> {
  const map = new Map<string, FinishedItem[]>();
  for (const i of items) map.set(i.day, [...(map.get(i.day) ?? []), i]);
  for (const list of map.values()) list.sort((a, b) => Number(!!b.posterUrl) - Number(!!a.posterUrl));
  return map;
}
