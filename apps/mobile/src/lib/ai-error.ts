import { t } from "@/lib/i18n";

/** Sunucu, yapay zekâ acil durdurmada `{ error: "ai_paused" }` (503) döner. */
export const AI_PAUSED = "ai_paused";

/** Yapay zekâ geçici olarak kapalı; hata değil, beklenen durum (Sentry'ye yazılmaz). */
export class AiPausedError extends Error {
  constructor() {
    super(t("common.aiPaused"));
    this.name = "AiPausedError";
  }
}

/** Sunucunun hata alanını okunur mesaja çevirir: `ai_paused` → arkadaşça metin, diğerleri olduğu gibi. */
export function aiErrorMessage(serverError: unknown, fallback: string): string {
  if (serverError === AI_PAUSED) return t("common.aiPaused");
  return typeof serverError === "string" && serverError ? serverError : fallback;
}
