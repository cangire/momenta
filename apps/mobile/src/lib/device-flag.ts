import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/** Yalnızca bu cihazda duran aç/kapa tercihi; değişince kullanan her ekran yenilenir. */
export function deviceFlag(key: string) {
  let value: boolean | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  function subscribe(listener: () => void) {
    listeners.add(listener);
    if (value === null) {
      AsyncStorage.getItem(key)
        .catch(() => null)
        .then((v) => {
          // Okuma sürerken Ayarlar'dan seçildiyse o geçerli.
          if (value !== null) return;
          value = v === "1";
          emit();
        });
    }
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    /** Tercih okunana kadar null (açılışta bir görünüp kaybolmasın). */
    use: (): boolean | null =>
      useSyncExternalStore(
        subscribe,
        () => value,
        () => null,
      ),
    set: async (next: boolean) => {
      value = next;
      emit();
      await AsyncStorage.setItem(key, next ? "1" : "0").catch(() => {});
    },
  };
}
