import { useSyncExternalStore } from "react";

/**
 * Bu oturumda engellenen kişiler: engellenince paylaşımları akıştan (ve listelerden) beklemeden kalkar. Sunucu
 * zaten engellenenleri akışa koymuyor; bu yalnızca yenilemeyi beklemeden anında gizlemek için (Apple 1.2).
 */
let blocked = new Set<string>();
const listeners = new Set<() => void>();

export function markBlocked(userId: string) {
  if (blocked.has(userId)) return;
  blocked = new Set(blocked).add(userId);
  listeners.forEach((l) => l());
}

export function markUnblocked(userId: string) {
  if (!blocked.has(userId)) return;
  const next = new Set(blocked);
  next.delete(userId);
  blocked = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useBlockedIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => blocked,
    () => blocked,
  );
}
