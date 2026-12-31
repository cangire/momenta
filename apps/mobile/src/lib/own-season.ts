import { useSyncExternalStore } from "react";

import { getThemeChoice, resolveTheme, type Season, type ThemeChoice } from "@/lib/supporter-theme";

/**
 * Oturum sahibinin destekçi teması: kutlama kutuları (bitirdin, yeni rozet) buradan okur, her kutu sunucuya sormaz.
 * Destekçi değilse, tema kapalıysa ya da henüz okunmadıysa null.
 */
let choice: ThemeChoice | null = null;
let owner: string | null = null;
const listeners = new Set<() => void>();

export function setOwnTheme(userId: string | null, next: ThemeChoice | null) {
  owner = userId;
  choice = next;
  listeners.forEach((l) => l());
}

/** Kullanıcı ya da üyelik değişince çağrılır. Okurken hesap değişirse geç gelen cevap yok sayılır. */
export async function loadOwnTheme(userId: string | undefined, isSupporter: boolean | undefined) {
  if (!userId || !isSupporter) return setOwnTheme(null, null);
  if (owner !== userId) setOwnTheme(userId, null);
  const before = choice;
  const next = await getThemeChoice(userId);
  if (owner === userId && choice === before) setOwnTheme(userId, next);
}

const read = (): Season | null => (choice ? resolveTheme(choice) : null);

export function useOwnSeason(): Season | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    read,
    read,
  );
}
