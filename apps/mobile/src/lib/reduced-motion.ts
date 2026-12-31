import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let reduced = false;
let started = false;
const listeners = new Set<() => void>();

function set(value: boolean) {
  if (value === reduced) return;
  reduced = value;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(set)
      .catch(() => {});
    AccessibilityInfo.addEventListener("reduceMotionChanged", set);
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Telefonda "Hareketi Azalt" açık mı; ayar değişince güncellenir. */
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => reduced,
    () => false,
  );
}
