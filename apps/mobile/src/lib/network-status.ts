import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

/**
 * Bağlantı var mı? Ek paket yok: sunucu istekleri (lib/supabase.ts) sonucu bildirir. Bir istek düşerse hemen "yok"
 * denmez, küçük bir istekle doğrulanır; bağlantı dönene kadar birkaç saniyede bir yeniden denenir.
 */
const RETRY_MS = 8_000;
const TIMEOUT_MS = 6_000;

let offline = false;
let probing = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let probe: (signal: AbortSignal) => Promise<unknown> = () => Promise.resolve();
const listeners = new Set<() => void>();

function set(v: boolean) {
  if (offline === v) return;
  offline = v;
  listeners.forEach((l) => l());
}

/** Sunucuya küçük istek; herhangi bir yanıt (hata kodu da) bağlantı var demektir. */
export function setProbe(p: (signal: AbortSignal) => Promise<unknown>) {
  probe = p;
}

async function check(): Promise<void> {
  // Arka planda işletim sistemi istekleri keser: bağlantı yok sayılmaz.
  if (probing || AppState.currentState === "background" || AppState.currentState === "inactive") return;
  probing = true;
  if (timer) clearTimeout(timer);
  timer = null;
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), TIMEOUT_MS);
  const ok = await probe(abort.signal).then(
    () => true,
    () => false,
  );
  clearTimeout(limit);
  probing = false;
  set(!ok);
  if (!ok) timer = setTimeout(() => void check(), RETRY_MS);
}

export function requestSucceeded() {
  if (!offline) return;
  if (timer) clearTimeout(timer);
  timer = null;
  set(false);
}

export function requestFailed(e: unknown) {
  // Ekrandan çıkınca iptal edilen istek bağlantı sorunu değildir.
  if ((e as { name?: string } | null)?.name === "AbortError" || offline) return;
  void check();
}

// Uygulamaya dönünce beklemeden yeniden bak.
AppState.addEventListener("change", (s) => {
  if (s === "active" && offline) void check();
});

export const isOffline = () => offline;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export const useOffline = () => useSyncExternalStore(subscribe, isOffline, () => false);
