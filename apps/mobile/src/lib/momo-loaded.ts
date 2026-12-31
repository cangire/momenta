import { useCallback, useEffect, useRef, useState } from "react";

/** Bir resim hiç gelmezse kedi en çok bu kadar bekletilir. */
export const WAIT_MS = 2500;

/** Üst üste binen resimlerin hepsi yüklenince `ready`: kedi parça parça değil, tek seferde belirir. */
export function useAllLoaded(needed: number): { ready: boolean; loaded: (part: string) => void } {
  const parts = useRef(new Set<string>());
  const [count, setCount] = useState(0);
  const [late, setLate] = useState(false);
  // Bir kez belirince sonradan takılan şapka ya da gözlük yüzünden yeniden gizlenmez.
  const [shown, setShown] = useState(false);
  const ready = shown || late || count >= needed;
  if (ready && !shown) setShown(true);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  const loaded = useCallback((part: string) => {
    parts.current.add(part);
    setCount(parts.current.size);
  }, []);
  return { ready, loaded };
}
