// Telefondaki kayıt. Tek anahtar, sürümlü. Hesap gelince sunucuya buradan eşitlenecek.
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Rates } from "@/lib/money";
import type { Trip } from "@/lib/types";

const KEY = "gezi:v1";
const BROKEN_KEY = "gezi:bozuk";
const RATES_KEY = "gezi:kur";

export interface Saved {
  trips: Trip[];
  currentId: string | null;
}
export const EMPTY: Saved = { trips: [], currentId: null };

const isTrip = (t: unknown): t is Trip => {
  const x = t as Trip;
  return !!x && typeof x.id === "string" && Array.isArray(x.days) && Array.isArray(x.expenses) && !!x.picks;
};

/** Bozuk kayıt sessizce ezilmez: yedeği ayrı anahtarda kalır, uygulama boş açılır. */
export async function loadTrips(): Promise<{ saved: Saved; broken: boolean }> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw === null) return { saved: EMPTY, broken: false };
  try {
    const v = JSON.parse(raw) as Saved;
    if (Array.isArray(v?.trips) && v.trips.every(isTrip)) return { saved: v, broken: false };
  } catch {
    // aşağıda yedeklenir
  }
  await AsyncStorage.setItem(BROKEN_KEY, raw);
  return { saved: EMPTY, broken: true };
}

export const saveTrips = (s: Saved) => AsyncStorage.setItem(KEY, JSON.stringify(s));

export async function loadRates(): Promise<Rates | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(RATES_KEY)) ?? "null") as Rates | null;
    return v?.perEuro?.TRY ? v : null;
  } catch {
    return null;
  }
}
export const saveRates = (r: Rates) => AsyncStorage.setItem(RATES_KEY, JSON.stringify(r));
