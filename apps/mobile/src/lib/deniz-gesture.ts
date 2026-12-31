import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";

/** Patisini yalar, havayı tırmalar, mısır kutusunu itip düşürür. */
export type DenizGesture = "lick" | "scratch" | "push";
export const DENIZ_GESTURES: DenizGesture[] = ["lick", "push", "scratch"];

const LENGTH: Record<DenizGesture, number> = { lick: 3200, scratch: 1900, push: 3000 };
/** İlk jest sayfa açıldıktan bu kadar sonra, sonrakiler bu arayla: arada bir, dikkat dağıtmadan. */
export const FIRST_MS = 5000;
export const EVERY_MS = 25_000;

/** Sırayla ve arada bir oynayan jest; `at` jestin başından sonuna 0 → 1. Liste boşsa ya da hareket azaltıldıysa yok. */
export function useDenizGesture(gestures?: DenizGesture[]): { gesture: DenizGesture | null; at: Animated.Value } {
  const still = useReducedMotion();
  const [gesture, setGesture] = useState<DenizGesture | null>(null);
  const [at] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still || !gestures?.length) return;
    let turn = 0;
    let timer: ReturnType<typeof setTimeout>;
    const play = () => {
      const next = gestures[turn++ % gestures.length];
      at.setValue(0);
      setGesture(next);
      Animated.timing(at, {
        toValue: 1,
        duration: LENGTH[next],
        easing: Easing.linear,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setGesture(null);
        timer = setTimeout(play, EVERY_MS);
      });
    };
    timer = setTimeout(play, FIRST_MS);
    return () => {
      clearTimeout(timer);
      at.stopAnimation();
      setGesture(null);
    };
  }, [still, gestures, at]);

  return { gesture, at };
}

type Track = [at: number[], value: number[]];
interface Moves {
  /** Pati omuzdan döner (derece; 0 sola uzanmış). */
  paw: Track;
  /** Baş boyundan eğilir (derece). */
  head: Track;
}

export const MOVES: Record<DenizGesture, Moves> = {
  // Pati ağza çıkar, baş dört kez iner kalkar.
  lick: {
    paw: [
      [0, 0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86, 1],
      [20, 126, 116, 126, 116, 126, 116, 126, 20],
    ],
    head: [
      [0, 0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86, 1],
      [0, -5, 3, -5, 3, -5, 3, -5, 0],
    ],
  },
  // Üç hızlı çekiş.
  scratch: {
    paw: [
      [0, 0.2, 0.32, 0.45, 0.57, 0.7, 0.82, 1],
      [0, 32, -34, 32, -34, 32, -34, 0],
    ],
    head: [
      [0, 0.2, 0.82, 1],
      [0, -5, -5, 0],
    ],
  },
  // İki kez yoklar, üçüncüde iter; sonra düşene bakar.
  push: {
    paw: [
      [0, 0.16, 0.24, 0.32, 0.42, 0.52, 0.7, 1],
      [15, 0, -26, 0, -26, 2, -38, 10],
    ],
    head: [
      [0, 0.16, 0.6, 0.72, 0.9, 1],
      [0, -6, -6, -11, -11, 0],
    ],
  },
};
