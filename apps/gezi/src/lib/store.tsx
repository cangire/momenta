import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";

import { localDay } from "@/lib/date";
import { notify } from "@/lib/dialog";
import { BUNDLED_RATES, parseEcb, type Rates } from "@/lib/money";
import { EMPTY, loadRates, loadTrips, saveRates, saveTrips, type Saved } from "@/lib/storage";
import type { Trip } from "@/lib/types";

const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

interface Store extends Saved {
  current: Trip | null;
  rates: Rates;
  add: (t: Trip) => void;
  /** Açık rehberi değiştirir. */
  update: (fn: (t: Trip) => Trip) => void;
  select: (id: string) => void;
  remove: (id: string) => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = use(Ctx);
  if (!s) throw new Error("StoreProvider eksik");
  return s;
}

/** Günde bir kez kur dosyası istenir; istekte kullanıcıya ait bilgi yoktur. Olmazsa eldeki kurla devam edilir. */
async function refreshRates(known: Rates): Promise<Rates | null> {
  if (known.date >= localDay(new Date())) return null;
  try {
    const res = await fetch(ECB_URL);
    const r = res.ok ? parseEcb(await res.text()) : null;
    return r && r.date > known.date ? r : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [rates, setRates] = useState(BUNDLED_RATES);
  const warned = useRef(false);

  useEffect(() => {
    loadTrips().then(
      ({ saved: s, broken }) => {
        setSaved(s);
        if (broken) notify("Rehberlerin açılamadı", "Kayıt bozulmuş. Yedeği telefonda duruyor, uygulama boş başladı.");
      },
      () => {
        // Okunamayan kaydın üstüne yazılmasın: uygulama açılmaz, kullanıcı yeniden dener.
        notify("Rehberlerin okunamadı", "Uygulamayı kapatıp yeniden aç.");
      },
    );
    loadRates().then(async (stored) => {
      const known = stored && stored.date > BUNDLED_RATES.date ? stored : BUNDLED_RATES;
      setRates(known);
      const fresh = await refreshRates(known);
      if (!fresh) return;
      setRates(fresh);
      await saveRates(fresh).catch(() => undefined); // yalnızca önbellek; yarın yeniden istenir
    });
  }, []);

  useEffect(() => {
    if (!saved || saved === EMPTY) return;
    saveTrips(saved).then(
      () => {
        warned.current = false;
      },
      () => {
        if (!warned.current) notify("Kaydedilemedi", "Son değişikliğin telefona yazılamadı. Boş yerini kontrol et.");
        warned.current = true;
      },
    );
  }, [saved]);

  if (!saved) return null;

  const change = (fn: (s: Saved) => Saved) => setSaved((s) => (s ? fn(s) : s));
  const store: Store = {
    ...saved,
    rates,
    current: saved.trips.find((t) => t.id === saved.currentId) ?? null,
    add: (t) => change((s) => ({ trips: [t, ...s.trips], currentId: t.id })),
    update: (fn) => change((s) => ({ ...s, trips: s.trips.map((t) => (t.id === s.currentId ? fn(t) : t)) })),
    select: (id) => change((s) => ({ ...s, currentId: id })),
    remove: (id) =>
      change((s) => {
        const trips = s.trips.filter((t) => t.id !== id);
        return { trips, currentId: s.currentId === id ? (trips[0]?.id ?? null) : s.currentId };
      }),
  };
  return <Ctx value={store}>{children}</Ctx>;
}
