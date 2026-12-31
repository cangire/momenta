// Anket isteğinin denetimi (community fonksiyonu): soru, 2-6 farklı içerik, süre, isteğe bağlı sohbet.

import { L } from "./i18n.ts";

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Seçilebilen süreler (saat); veritabanındaki create_poll ile aynı. */
export const POLL_HOURS = [24, 72, 168];

export interface PollInput {
  question: string;
  mediaIds: string[];
  hours: number;
  groupId: string | null;
  /** Kişi sohbeti: anketin bağlandığı öneri. */
  recommendationId: string | null;
  followersOnly: boolean;
}

export function parsePoll(input: Record<string, unknown>): PollInput | { error: string } {
  const question = typeof input.question === "string" ? input.question.trim() : "";
  if (question.length < 2) return { error: L("Bir soru yaz.", "Write a question.") };
  if (question.length > 200)
    return { error: L("Soru en fazla 200 karakter.", "Questions can be up to 200 characters.") };
  const mediaIds = [
    ...new Set((Array.isArray(input.mediaIds) ? input.mediaIds : []).map((x) => String(x).toLowerCase())),
  ];
  if (mediaIds.length < 2 || mediaIds.length > 6)
    return { error: L("2 ile 6 arasında içerik seç.", "Pick between 2 and 6 titles.") };
  if (mediaIds.some((id) => !UUID_RE.test(id))) return { error: L("Geçersiz içerik", "Invalid content") };
  const hours = Number(input.hours);
  if (!POLL_HOURS.includes(hours)) return { error: L("Geçersiz süre", "Invalid duration") };
  const groupId = input.groupId ? String(input.groupId) : null;
  if (groupId && !UUID_RE.test(groupId)) return { error: L("Geçersiz sohbet", "Invalid chat") };
  const recommendationId = input.recommendationId ? String(input.recommendationId) : null;
  if (recommendationId && (groupId || !UUID_RE.test(recommendationId)))
    return { error: L("Geçersiz sohbet", "Invalid chat") };
  const followersOnly = !groupId && !recommendationId && input.followersOnly === true;
  return { question, mediaIds, hours, groupId, recommendationId, followersOnly };
}
