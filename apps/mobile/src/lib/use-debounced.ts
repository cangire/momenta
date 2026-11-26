import { useEffect, useState } from "react";

/** Değer `delay` ms boyunca değişmediğinde güncellenir — her tuşta istek atmamak için. */
export function useDebounced<T>(value: T, delay = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
