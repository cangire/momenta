import type { MediaType } from "@momenta/shared";

import { emitFinished } from "@/lib/finished-event";
import { emitMomoMoment } from "@/lib/momo-moment";
import { supabase } from "@/lib/supabase";

/** Bitirme günü ("2024-05-31") ve önceki bitirişler (eskiden yeniye); bilinmeyen tarih null. */
export interface Finish {
  on: string | null;
  past: (string | null)[];
}

/** Bitirilen kaydın tarihleri; bitmemişse ya da sunucuda alan yoksa null (satır gösterilmez). */
export async function getFinish(userId: string, mediaId: string): Promise<Finish | null> {
  const { data, error } = await supabase
    .from("user_library")
    .select("status, finished_on, past_finishes")
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (error || data?.status !== "completed") return null;
  return { on: data.finished_on ?? null, past: data.past_finishes ?? [] };
}

/** Tarihi düzeltir; null: ne zaman bitirildiği bilinmiyor (hiçbir yılın özetine girmez). */
export async function setFinishedOn(userId: string, mediaId: string, on: string | null): Promise<void> {
  const { error } = await supabase
    .from("user_library")
    .update({ finished_on: on })
    .eq("user_id", userId)
    .eq("media_id", mediaId);
  if (error) throw error;
}

/** "Tekrar izledim": eldeki tarih geçmişe geçer, bugün yeni bitiriş olur. */
export async function finishAgain(mediaId: string): Promise<void> {
  const { error } = await supabase.rpc("finish_again", { p_media: mediaId });
  if (error) throw error;
  emitFinished();
  emitMomoMoment({ mediaId, kind: "completed", again: true });
}

/** Bitirilmiş diziyi yeniden izlemeye başla: ilk bitirme tarihi geçmişe geçer, durum "izliyorum" olur. */
export async function startAgain(mediaId: string, at: { season: number; episode: number }): Promise<void> {
  const { error } = await supabase.rpc("start_again", {
    p_media: mediaId,
    p_season: at.season,
    p_episode: at.episode,
  });
  if (error) throw error;
  emitMomoMoment({ mediaId, kind: "in_progress", ...at, again: true });
}

/** Yarıda kalmış seriyi geriden yeniden izlemeye başla: gelinen yer saklanır, oraya ulaşınca kendiliğinden silinir. */
export async function restartAt(mediaId: string, at: { season: number; episode: number }): Promise<void> {
  const { error } = await supabase.rpc("restart_at", {
    p_media: mediaId,
    p_season: at.season,
    p_episode: at.episode,
  });
  if (error) throw error;
  emitMomoMoment({ mediaId, kind: "in_progress", ...at, again: true });
}

/** Yanlış dokunuş: eski bitirme tarihi ve yeri geri gelir. */
export async function undoStartAgain(mediaId: string, at: { season: number; episode: number }): Promise<void> {
  const { error } = await supabase.rpc("undo_start_again", {
    p_media: mediaId,
    p_season: at.season,
    p_episode: at.episode,
  });
  if (error) throw error;
}

export async function undoFinishAgain(mediaId: string): Promise<void> {
  const { error } = await supabase.rpc("undo_finish_again", { p_media: mediaId });
  if (error) throw error;
}

/** Türün fiili: izledim / okudum / dinledim / bitirdim. */
export function finishVerb(type: MediaType): "watch" | "read" | "listen" | "play" {
  switch (type) {
    case "movie":
    case "tv":
    case "anime":
    case "youtube":
      return "watch";
    case "music":
    case "podcast":
    case "audiobook":
      return "listen";
    case "game":
      return "play";
    default:
      return "read";
  }
}
