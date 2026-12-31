import { useEffect, useState } from "react";
import { Animated, Easing, Platform } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";

/** Patisini yalar, havayı tırmalar, mısır kutusunu itip çubuğun kenarından düşürür. */
export type DenizGesture = "lick" | "scratch" | "push";
export const DENIZ_GESTURES: DenizGesture[] = ["lick", "push", "scratch"];

const LENGTH: Record<DenizGesture, number> = { lick: 3200, scratch: 1900, push: 4200 };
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

/** Dönen hareketlerde: tarayıcıda yerel sürücü istenirse Animated.loop tek tur oynayıp donuyor. */
export const LOOP_NATIVE = Platform.OS !== "web";

/** Durmadan 0 → 1 dönen değer: kuyruk dalgası ve kulaklar. Hareket azaltıldıysa 0'da durur. */
export function useWave(duration: number, still: boolean): Animated.Value {
  const [wave] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const run = Animated.loop(
      Animated.timing(wave, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: LOOP_NATIVE }),
    );
    run.start();
    return () => {
      run.stop();
      wave.setValue(0);
    };
  }, [still, duration, wave]);
  return wave;
}

export type Track = [at: number[], value: number[]];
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
  // Sağa döner, iki kez yoklar, gerilip vurur; kutu kenarda sallanıp düşerken arkasından bakar.
  push: {
    paw: [
      [0, 0.1, 0.17, 0.21, 0.27, 0.32, 0.38, 0.48, 0.52, 0.58, 0.68, 0.9, 1],
      [15, 5, 4, -31, 0, -33, 2, 24, -40, -42, -8, 5, 15],
    ],
    head: [
      [0, 0.1, 0.32, 0.46, 0.53, 0.68, 0.76, 0.86, 0.94, 1],
      [0, -4, -5, 3, -9, -9, -15, -15, 0, 0],
    ],
  },
};

/** Anlar arasını yumuşatır (hızlanıp yavaşlayarak): düz çizgi hareket robot gibi durur. */
export function smooth([at, value]: Track, steps = 5): Track {
  const out: Track = [[at[0]], [value[0]]];
  for (let i = 1; i < at.length; i++)
    for (let s = 1; s <= steps; s++) {
      const ease = (1 - Math.cos((Math.PI * s) / steps)) / 2;
      out[0].push(at[i - 1] + ((at[i] - at[i - 1]) * s) / steps);
      out[1].push(value[i - 1] + (value[i] - value[i - 1]) * ease);
    }
  return out;
}
