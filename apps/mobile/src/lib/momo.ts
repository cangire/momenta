import { useSyncExternalStore } from "react";

import { deviceFlag } from "@/lib/device-flag";
import { onFinished } from "@/lib/finished-event";

/**
 * Asistan kedisi Momo: ana sayfada "Asistana sor" çubuğunun üstünde oturur. Tepkileri hazırdır (yapay zekâ
 * çağrılmaz, hiçbir şey sunucuya gitmez); yalnızca dokunup soru sorunca Asistan çalışır. Kendiliğinden bildirim atmaz.
 */
export type MomoMood = "idle" | "happy" | "sleep";
/** Çizimin hâlleri: kızgınlık yalnızca çok sevilince (lib/momo-pets.ts). */
export type CatMood = MomoMood | "cross";

/** Bir şey bitirince bu kadar süre sevinçli kalır. */
const HAPPY_MS = 2 * 60 * 60_000;
const SLEEP_UNTIL = 6;

let finishedAt: number | null = null;
/** Kaçıncı bitirme: sevinç cümlesi her seferinde değişsin. */
let finishes = 0;
onFinished(() => {
  finishedAt = Date.now();
  finishes++;
});

export interface MomoState {
  mood: MomoMood;
  /** Cümlelerden hangisi (0, 1, 2…); ekran kendi listesinin uzunluğuna göre seçer. */
  turn: number;
}

export function momoState(now = new Date()): MomoState {
  if (finishedAt !== null && now.getTime() - finishedAt < HAPPY_MS) return { mood: "happy", turn: finishes };
  // Gün içinde aynı cümle kalır, her dönüşte değişip dikkat dağıtmaz.
  return { mood: now.getHours() < SLEEP_UNTIL ? "sleep" : "idle", turn: now.getDate() };
}

const hiddenFlag = deviceFlag("momenta.momoHidden");
/** Kullanıcı kediyi kapattı mı; tercih okunana kadar null. */
export const useMomoHidden = hiddenFlag.use;
export const setMomoHidden = hiddenFlag.set;

const quietFlag = deviceFlag("momenta.momoQuiet");
/** Momo dursun ama içerikler hakkında konuşmasın; tercih okunana kadar null. */
export const useMomoQuiet = quietFlag.use;
export const setMomoQuiet = quietFlag.set;

let talking = false;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/** Momo altta konuşurken "bitirdin" kutusundaki yerinden iner: ekranda tek kedi olsun. */
export function setMomoTalking(value: boolean) {
  if (value === talking) return;
  talking = value;
  listeners.forEach((l) => l());
}

export function useMomoTalking(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => talking,
    () => false,
  );
}
