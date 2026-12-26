import type { LibraryStatus } from "@momenta/shared";

import { saveLibraryEntry } from "@/lib/library";
import { supabase } from "@/lib/supabase";

export interface BookPages {
  status: LibraryStatus | null;
  page: number;
  /** Kullanıcının kendi baskısı; yazmadıysa null (katalogdaki sayı kullanılır). */
  total: number | null;
}

export const MAX_PAGES = 5000;

/** Kitapta kalınan sayfa; sunucuda alan yoksa null (kart gösterilmez). */
export async function getBookPages(userId: string, mediaId: string): Promise<BookPages | null> {
  const { data, error } = await supabase
    .from("user_library")
    .select("status, progress_episode, page_total")
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (error) return null;
  return { status: data?.status ?? null, page: data?.progress_episode ?? 0, total: data?.page_total ?? null };
}

/** Sayfayı kaydeder; kitap kütüphanede değilse ya da sıradaysa "okuyorum" olur, son sayfada "okudum". */
export async function saveBookPages(
  userId: string,
  mediaId: string,
  current: BookPages,
  next: { page: number; total: number | null },
): Promise<LibraryStatus> {
  const done = !!next.total && next.page >= next.total;
  const status: LibraryStatus = done ? "completed" : "in_progress";
  // Durum değişmediyse kayıt yeniden yazılmaz: her sayfa Akış'a yeni hareket olarak düşmesin.
  if (current.status !== status) {
    const { data } = current.status
      ? await supabase.from("user_library").select("rating").eq("user_id", userId).eq("media_id", mediaId).maybeSingle()
      : { data: null };
    await saveLibraryEntry(userId, mediaId, { status, rating: data?.rating ?? null });
  }
  const { error } = await supabase
    .from("user_library")
    .update({ progress_season: 1, progress_episode: next.page, page_total: next.total })
    .eq("user_id", userId)
    .eq("media_id", mediaId);
  if (error) throw error;
  return status;
}
