import { useEffect, useState } from "react";
import { Animated, Easing, Platform } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";

/** Patisini yalar, havayı tırmalar, mısır kutusunu itip çubuğun kenarından düşürür. */
export type MomoGesture = "lick" | "scratch" | "push";
export const MOMO_GESTURES: MomoGesture[] = ["lick", "push", "scratch"];

export const LENGTH: Record<MomoGesture, number> = { lick: 4400, scratch: 2500, push: 4200 };
/** İlk jest sayfa açıldıktan bu kadar sonra, sonrakiler bu arayla: arada bir, dikkat dağıtmadan. */
export const FIRST_MS = 5000;
export const EVERY_MS = 25_000;

/** Sırayla ve arada bir oynayan jest; `at` jestin başından sonuna 0 → 1. Liste boşsa ya da hareket azaltıldıysa yok. */
export function useMomoGesture(gestures?: MomoGesture[]): { gesture: MomoGesture | null; at: Animated.Value } {
  const still = useReducedMotion();
  const [gesture, setGesture] = useState<MomoGesture | null>(null);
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
  /** Pati omuzdan döner (derece; 0 yana uzanmış, -70 gövdenin üstünde dinlenir). */
  paw: Track;
  /** Baş boyundan eğilir (derece). */
  head: Track;
  /** Beden oturduğu yerden eğilir (derece; eksi patinin yanına). */
  body: Track;
}

export const MOVES: Record<MomoGesture, Moves> = {
  // Pati ağza çıkar, baş dört kez iner kalkar.
  lick: {
    paw: [
      [0, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.74, 0.9, 1],
      [-70, 126, 116, 126, 116, 126, 116, 126, -70, -70],
    ],
    head: [
      [0, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.74, 0.9, 1],
      [0, -5, 3, -5, 3, -5, 3, -5, 0, 0],
    ],
    body: [
      [0, 1],
      [0, 0],
    ],
  },
  // Üç hızlı çekiş.
  scratch: {
    paw: [
      [0, 0.18, 0.3, 0.41, 0.52, 0.63, 0.74, 0.9, 1],
      [-70, 32, -34, 32, -34, 32, -34, -70, -70],
    ],
    head: [
      [0, 0.2, 0.82, 1],
      [0, -5, -5, 0],
    ],
    body: [
      [0, 0.2, 0.82, 1],
      [0, -2, -2, 0],
    ],
  },
  // Kutuya doğru eğilir, iki kez yoklar, gerilip vurur; kutu kenarda sallanıp düşerken arkasından bakar.
  push: {
    paw: [
      [0, 0.1, 0.17, 0.21, 0.27, 0.32, 0.38, 0.48, 0.52, 0.58, 0.68, 0.88, 1],
      [-70, -10, 2, -31, 0, -33, 2, 24, -38, -40, -30, -70, -70],
    ],
    head: [
      [0, 0.1, 0.32, 0.46, 0.53, 0.68, 0.76, 0.86, 0.94, 1],
      [0, -5, -5, 4, -7, -6, -11, -11, 0, 0],
    ],
    body: [
      [0, 0.1, 0.21, 0.27, 0.32, 0.38, 0.47, 0.525, 0.62, 0.76, 0.86, 0.96, 1],
      [0, -1, -2.5, -1, -2.5, -1, 3, -7, -4, -6, -6, 0, 0],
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
