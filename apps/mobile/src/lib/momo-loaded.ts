import { useCallback, useRef, useState } from "react";

/** Üst üste binen resimlerin hepsi yüklenince `ready`: kedi parça parça değil, tek seferde belirir; eksikle hiç görünmez. */
export function useAllLoaded(needed: number): { ready: boolean; loaded: (part: string) => void } {
  const parts = useRef(new Set<string>());
  const [count, setCount] = useState(0);
  // Bir kez belirince sonradan takılan şapka ya da gözlük yüzünden yeniden gizlenmez.
  const [shown, setShown] = useState(false);
  const ready = shown || count >= needed;
  if (ready && !shown) setShown(true);

  const loaded = useCallback((part: string) => {
    parts.current.add(part);
    setCount(parts.current.size);
  }, []);
  return { ready, loaded };
}
