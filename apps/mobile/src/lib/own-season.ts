import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { getThemeChoice, resolveTheme, THEME_CHOICES, type Season, type ThemeChoice } from "@/lib/supporter-theme";

/**
 * Oturum sahibinin destekçi teması: kutlama kutuları (bitirdin, yeni rozet) buradan okur, her kutu sunucuya sormaz.
 * Destekçi değilse, tema kapalıysa ya da henüz okunmadıysa null.
 */
const KEY = "momenta.ownTheme";
/** İlk açılışta tema en çok bu kadar beklenir. */
export const THEME_WAIT_MS = 2500;

let choice: ThemeChoice | null = null;
let owner: string | null = null;
/** Destekçinin teması sorulmuş ama ne cihazda ne sunucudan gelmiş. */
let waiting = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function apply(userId: string | null, next: ThemeChoice | null, wait = false) {
  owner = userId;
  choice = next;
  waiting = wait;
  clearTimeout(timer);
  if (wait) timer = setTimeout(() => apply(owner, choice), THEME_WAIT_MS);
  listeners.forEach((l) => l());
}

export function setOwnTheme(userId: string | null, next: ThemeChoice | null) {
  apply(userId, next);
  if (userId && next) AsyncStorage.setItem(KEY, JSON.stringify({ userId, choice: next })).catch(() => {});
}

/** Bu cihazda en son görülen tercih; başka hesabınki sayılmaz. */
async function remembered(userId: string): Promise<ThemeChoice | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null");
    return saved?.userId === userId && THEME_CHOICES.includes(saved.choice) ? saved.choice : null;
  } catch {
    return null;
  }
}

/**
 * Kullanıcı ya da üyelik değişince çağrılır. Önce cihazdaki son tercih gelir ki şapka sonradan belirmesin, sonra
 * sunucudaki. Okurken hesap değişirse geç gelen cevap yok sayılır.
 */
export async function loadOwnTheme(userId: string | undefined, isSupporter: boolean | undefined) {
  if (!userId || !isSupporter) return setOwnTheme(null, null);
  if (owner !== userId) apply(userId, null, true);
  const server = getThemeChoice(userId);
  const saved = choice ? null : await remembered(userId);
  if (owner !== userId) return;
  if (saved && !choice) apply(userId, saved);
  const before = choice;
  const next = await server;
  if (owner !== userId || choice !== before) return;
  // Okunamadıysa cihazdaki kalır.
  if (next) setOwnTheme(userId, next);
  else apply(userId, choice);
}

const read = (): Season | null => (choice ? resolveTheme(choice) : null);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOwnSeason(): Season | null {
  return useSyncExternalStore(subscribe, read, read);
}

const isWaiting = () => waiting;
/** Tema birazdan gelecek: Momo şapkasız belirip sonradan takmasın diye bekler. */
export function useOwnSeasonWaiting(): boolean {
  return useSyncExternalStore(subscribe, isWaiting, isWaiting);
}
