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

/**
 * `useDebounced` gibi, ama beklemeden de bitirilebilir: ikinci değer çağrılınca (klavyede Ara'ya basmak gibi) verilen
 * değer hemen geçerli olur.
 */
export function useSettled<T>(value: T, delay: number): [T, (v: T) => void] {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return [settled, setSettled];
}
