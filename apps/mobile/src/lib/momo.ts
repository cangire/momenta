import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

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
const KEY = "momenta.momoHidden";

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

let hidden: boolean | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (hidden === null) {
    AsyncStorage.getItem(KEY)
      .catch(() => null)
      .then((v) => {
        // Okuma sürerken Ayarlar'dan seçildiyse o geçerli.
        if (hidden !== null) return;
        hidden = v === "1";
        emit();
      });
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Kullanıcı kediyi kapattı mı; tercih okunana kadar null (açılışta bir görünüp kaybolmasın). */
export function useMomoHidden(): boolean | null {
  return useSyncExternalStore(
    subscribe,
    () => hidden,
    () => null,
  );
}

export async function setMomoHidden(value: boolean) {
  hidden = value;
  emit();
  await AsyncStorage.setItem(KEY, value ? "1" : "0").catch(() => {});
}

let talking = false;
/** Momo altta konuşurken "bitirdin" kutusundaki yerinden iner: ekranda tek kedi olsun. */
export function setMomoTalking(value: boolean) {
  if (value === talking) return;
  talking = value;
  emit();
}

export function useMomoTalking(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => talking,
    () => false,
  );
}
