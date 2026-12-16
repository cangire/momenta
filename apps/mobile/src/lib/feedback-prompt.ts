import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * "Momenta nasıl gidiyor?" kartı (ana sayfa): kullanıcı uygulamayı 3 farklı gün açtıktan sonra bir kez gösterilir.
 * Kapatılırsa 30 gün, bir seçenek seçilirse (forma gidildi) 60 gün sonra yeniden sorulur. Durum yalnızca cihazda,
 * kullanıcı başına tutulur.
 */
export const PROMPT_AFTER_DAYS = 3;
export const SNOOZE_DISMISS_DAYS = 30;
export const SNOOZE_ANSWER_DAYS = 60;
const DAY_MS = 86_400_000;

export interface PromptState {
  /** Uygulamanın açıldığı farklı günler (YYYY-MM-DD), en fazla PROMPT_AFTER_DAYS tane. */
  days: string[];
  /** Bu tarihten önce sorulmaz (ISO). */
  nextAt?: string;
}

export type Mood = "love" | "ok" | "bad";

const key = (userId: string) => `momenta.feedbackPrompt:${userId}`;
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

export function recordDay(state: PromptState, now: Date): PromptState {
  const today = dayOf(now);
  if (state.days.includes(today)) return state;
  return { ...state, days: [...state.days, today].slice(-PROMPT_AFTER_DAYS) };
}

export function isDue(state: PromptState, now: Date): boolean {
  if (state.nextAt && now.getTime() < new Date(state.nextAt).getTime()) return false;
  return state.days.length >= PROMPT_AFTER_DAYS;
}

/** Ertele: gün sayacı sıfırlanır, belirtilen süre geçince ve yine 3 farklı gün açılınca sorulur. */
export function snoozed(now: Date, days: number): PromptState {
  return { days: [], nextAt: new Date(now.getTime() + days * DAY_MS).toISOString() };
}

async function read(userId: string): Promise<PromptState> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    const parsed = raw ? (JSON.parse(raw) as PromptState) : null;
    return parsed && Array.isArray(parsed.days) ? parsed : { days: [] };
  } catch {
    return { days: [] };
  }
}

async function write(userId: string, state: PromptState) {
  await AsyncStorage.setItem(key(userId), JSON.stringify(state)).catch(() => {});
}

/** Bugünü sayar ve kartın gösterilip gösterilmeyeceğini döndürür. */
export async function checkFeedbackPrompt(userId: string, now = new Date()): Promise<boolean> {
  const before = await read(userId);
  const after = recordDay(before, now);
  if (after !== before) await write(userId, after);
  return isDue(after, now);
}

export async function snoozeFeedbackPrompt(userId: string, answered: boolean, now = new Date()) {
  await write(userId, snoozed(now, answered ? SNOOZE_ANSWER_DAYS : SNOOZE_DISMISS_DAYS));
}

/** Seçilen ruh haline göre formun türü. */
export const moodKind = (mood: Mood) => (mood === "bad" ? "bug" : "idea");
