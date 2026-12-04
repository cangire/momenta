import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import { useAuth } from "@/providers/auth-provider";

/**
 * Destekçi ayrıcalığı: eser sayfalarında anlık ve kesit paylaşımlarını gizle. Tercih cihazda tutulur; yalnızca
 * destekçilikte geçerli (üyelik bitince paylaşımlar yeniden görünür, tercih silinmez).
 */
const KEY = "momenta.hideTitleMemes";
let cached: boolean | null = null;
const listeners = new Set<(v: boolean) => void>();

export async function getHideTitleMemes(): Promise<boolean> {
  if (cached === null) cached = (await AsyncStorage.getItem(KEY).catch(() => null)) === "1";
  return cached;
}

export async function setHideTitleMemes(v: boolean) {
  cached = v;
  listeners.forEach((l) => l(v));
  await AsyncStorage.setItem(KEY, v ? "1" : "0").catch(() => {});
}

/** Eser sayfası: paylaşımlar gizlensin mi (tercih açık ve kullanıcı destekçi). */
export function useHideTitleMemes(): boolean {
  const { profile } = useAuth();
  const [on, setOn] = useState(cached ?? false);
  useEffect(() => {
    let cancelled = false;
    getHideTitleMemes().then((v) => !cancelled && setOn(v));
    listeners.add(setOn);
    return () => {
      cancelled = true;
      listeners.delete(setOn);
    };
  }, []);
  return on && !!profile?.is_supporter;
}
