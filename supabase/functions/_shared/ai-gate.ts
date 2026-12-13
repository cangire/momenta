// Yapay zekâ acil durdurma: isteğe bağlı özellikler (asistan, meme-ai, creator-ai, öneriler, geri bildirim
// değerlendirmesi) Claude'u çağırmadan önce `aiAllowed` sorar. Moderasyon / spoiler kontrolü gibi güvenlik özellikleri bunu KULLANMAZ.
// ai_allowed() = elle durdurulmadı (app_config.ai_paused) ve bugünkü maliyet sert limiti aşmadı.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { json } from "./http.ts";

const TTL_MS = 60_000;
let cache: { at: number; ok: boolean } | null = null;

/** Önbelleği temizle (testler için). */
export function resetAiGateCache() {
  cache = null;
}

/** Yapay zekâ kullanılabilir mi? Sonuç ~60 sn bellekte tutulur (isolate başına). Sorgu hatasında izin verir. */
// deno-lint-ignore no-explicit-any
export async function aiAllowed(db: SupabaseClient | any, now = Date.now()): Promise<boolean> {
  if (cache && now - cache.at < TTL_MS) return cache.ok;
  let ok = true;
  try {
    const { data, error } = await db.rpc("ai_allowed");
    if (!error && data === false) ok = false;
  } catch (e) {
    console.warn("ai_allowed sorulamadı", e);
  }
  cache = { at: now, ok };
  return ok;
}

/** Kapalıysa 503 `ai_paused` yanıtı, açıksa null. */
// deno-lint-ignore no-explicit-any
export async function aiPausedResponse(db: SupabaseClient | any): Promise<Response | null> {
  return (await aiAllowed(db)) ? null : json({ error: "ai_paused" }, 503);
}
