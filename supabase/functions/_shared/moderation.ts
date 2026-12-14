// Dil denetimi (Claude Haiku 5.5): hakaret, nefret söylemi, taciz, tehdit, cinsel içerik ve kişisel bilgi
// paylaşımı engellenir; sert ama içerikle ilgili eleştiri serbesttir (üretici geliştirsin diye).

import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { L, lang } from "./i18n.ts";
import { logAi } from "./ai-log.ts";

const SYSTEM = `Sen Momenta'nın içerik denetçisisin. Kullanıcıların yazdığı Türkçe (bazen başka dilde) metinleri değerlendirirsin.

ENGELLE (allowed=false):
- Bir kişiye ya da gruba hakaret, aşağılama, küfürle saldırı
- Nefret söylemi (din, etnik köken, cinsiyet, cinsel yönelim, engellilik vb. üzerinden)
- Taciz, tehdit, zorbalık, intihara / kendine zarara teşvik
- Cinsel içerik, müstehcenlik; reşit olmayanları içeren her türlü cinsel ima
- Başkasının kişisel bilgisi (telefon, adres, kimlik), dolandırıcılık, spam / reklam

İZİN VER (allowed=true):
- Sert ama esere yönelik eleştiri ("senaryo çok zayıf", "animasyon kötü olmuş", "bence hiç beğenmedim")
- Hafif argo ya da kimseye yönelmeyen ünlemler
- Eserin konusu karanlık olsa da (şiddet, savaş, suç) anlatım amaçlı metinler

"reason": engellendiyse kullanıcıya gösterilecek kısa, kibar Türkçe açıklama (en fazla 15 kelime); izin verildiyse boş.`;

const Verdict = z.object({ allowed: z.boolean(), reason: z.string() });

const BLOCKED = () => L("Bu metin topluluk kurallarına uymuyor.", "This text goes against the community guidelines.");

/**
 * Modelin yanıtından karar: reddederse (refusal) engellenir; yanıt okunamazsa izin verilir (fail-open, şikâyet ve
 * yönetici denetimi devrede); engellenip gerekçe boşsa genel açıklama gösterilir.
 */
export function verdictOf(
  stopReason: string | null | undefined,
  parsed: { allowed: boolean; reason: string } | null | undefined,
): { allowed: boolean; reason: string } {
  if (stopReason === "refusal") return { allowed: false, reason: BLOCKED() };
  if (!parsed) return { allowed: true, reason: "" };
  return { allowed: parsed.allowed, reason: parsed.allowed ? "" : parsed.reason.trim() || BLOCKED() };
}

/** Metin uygun mu? Hizmet hata verirse yayına izin verilir (şikâyet ve yönetici denetimi devrede). */
export async function moderate(text: string): Promise<{ allowed: boolean; reason: string }> {
  const trimmed = text.trim().slice(0, 6000);
  if (!trimmed) return { allowed: true, reason: "" };
  try {
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
    const res = await client.messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 300,
      system: [{ type: "text", text: lang() === "en" ? `${SYSTEM}\n\nWrite "reason" in English.` : SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `METİN:\n${trimmed}` }],
      output_config: { effort: "low", format: zodOutputFormat(Verdict) },
    });
    await logAi("moderation", "claude-haiku-5-5", res.usage, null);
    return verdictOf(res.stop_reason, res.parsed_output);
  } catch (e) {
    console.error("Denetim hatası:", e);
    return { allowed: true, reason: "" };
  }
}
