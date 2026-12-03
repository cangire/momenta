// Yapay zekâ maliyet takibi: her Claude çağrısının token sayıları ve tahmini maliyeti ai_calls tablosuna yazılır.
// Fiyatlar milyon token başına USD (Claude fiyat listesi, Aralık 2026). Önbellek yazma ücreti girişin 1,25 katı
// (5 dakikalık önbellek) varsayılır. Tablo yalnızca yöneticinin RPC'siyle okunur.
import { adminClient } from "./http.ts";

const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export interface AiUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** Tahmini maliyet (USD). Bilinmeyen modelde Opus fiyatı (üst sınır). */
export function aiCost(model: string, u: AiUsage | null | undefined): number {
  const p = PRICES[model] ?? PRICES["claude-opus-5-5"];
  if (!u) return 0;
  return (
    ((u.input_tokens ?? 0) * p.input +
      (u.output_tokens ?? 0) * p.output +
      (u.cache_read_input_tokens ?? 0) * p.cacheRead +
      (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    1_000_000
  );
}

/** Çağrıyı kaydet. Hata olursa sessiz geçer (asıl işi bozmasın). */
export async function logAi(fn: string, model: string, usage: AiUsage | null | undefined, userId?: string | null) {
  try {
    await adminClient()
      .from("ai_calls")
      .insert({
        fn,
        model,
        user_id: userId ?? null,
        input_tokens: usage?.input_tokens ?? 0,
        output_tokens: usage?.output_tokens ?? 0,
        cache_read_tokens: usage?.cache_read_input_tokens ?? 0,
        cache_write_tokens: usage?.cache_creation_input_tokens ?? 0,
        cost_usd: aiCost(model, usage),
      });
  } catch (e) {
    console.warn("ai_calls kaydedilemedi", e);
  }
}
