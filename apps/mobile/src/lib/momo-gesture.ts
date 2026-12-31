import { useEffect, useState } from "react";
import { Animated, Easing, Platform } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";

/** Patisini yalar, havayı tırmalar, mısır kutusunu itip çubuğun kenarından düşürür, kelebek kovalar, esneyip gerinir. */
export type MomoGesture = "lick" | "scratch" | "push" | "chase" | "yawn";
export const MOMO_GESTURES: MomoGesture[] = ["lick", "push", "chase", "scratch", "yawn"];
/** Uyurken yalnızca esner. */
export const SLEEP_GESTURES: MomoGesture[] = ["yawn"];

export const LENGTH: Record<MomoGesture, number> = { lick: 4400, scratch: 2500, push: 4200, chase: 7600, yawn: 3800 };
/** İlk jest sayfa açıldıktan bu kadar sonra, sonrakiler bu arayla: arada bir, dikkat dağıtmadan. */
export const FIRST_MS = 5000;
export const EVERY_MS = 25_000;

/** Sıra sayfalar arasında sürer: yoksa kısa ziyaretlerde hep ilk jest görülür. */
let turn = 0;
export function resetGestures() {
  turn = 0;
}

/** Sırayla ve arada bir oynayan jest; `at` jestin başından sonuna 0 → 1. Liste boşsa ya da hareket azaltıldıysa yok. */
export function useMomoGesture(gestures?: MomoGesture[]): { gesture: MomoGesture | null; at: Animated.Value } {
  const still = useReducedMotion();
  const [gesture, setGesture] = useState<MomoGesture | null>(null);
  const [at] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still || !gestures?.length) return;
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
  /** Gerinince boyu uzar (kat). */
  stretch?: Track;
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
  // Kelebeği izler, iki kez uzanıp kaçırır; burnuna konunca kıpırdamadan bakar.
  chase: {
    paw: [
      [0, 0.2, 0.28, 0.34, 0.4, 0.48, 0.55, 0.61, 0.72, 0.9, 1],
      [-70, -70, 48, -12, 10, 20, 70, 8, -70, -70, -70],
    ],
    head: [
      [0, 0.12, 0.3, 0.36, 0.46, 0.56, 0.62, 0.69, 0.75, 0.88, 0.95, 1],
      [0, -7, -5, -9, -6, -4, 2, 5, 0, 0, -6, 0],
    ],
    body: [
      [0, 0.22, 0.29, 0.35, 0.44, 0.53, 0.59, 0.7, 1],
      [0, 0, 2, -6, -1, 1, -4, 0, 0],
    ],
  },
  // Başını geriye atıp ağzını açar, boyu uzar, patisini yana gerer.
  yawn: {
    paw: [
      [0, 0.12, 0.34, 0.44, 0.52, 0.6, 0.84, 0.9, 1],
      [-70, -70, 22, 28, 24, 28, -70, -70, -70],
    ],
    head: [
      [0, 0.12, 0.38, 0.62, 0.82, 1],
      [0, -2, 9, 9, 0, 0],
    ],
    body: [
      [0, 0.36, 0.62, 0.84, 1],
      [0, 2, 2, 0, 0],
    ],
    stretch: [
      [0, 0.12, 0.4, 0.62, 0.8, 0.88, 1],
      [1, 0.97, 1.07, 1.07, 0.97, 1, 1],
    ],
  },
};

/** Kelebeğin yolu (tuval birimi, scripts/momo-kedi.mjs): iki kez elinden kaçar, burnuna konar, uçup gider. */
const FLIGHT_AT = [0, 0.1, 0.18, 0.26, 0.33, 0.39, 0.46, 0.54, 0.6, 0.67, 0.75, 0.88, 0.94, 1];
export const FLIGHT: { x: Track; y: Track } = {
  x: [FLIGHT_AT, [-98, -64, -72, -58, -62, -84, -58, -50, -30, 14, 0, 0, -48, -98]],
  y: [FLIGHT_AT, [-128, -104, -78, -72, -64, -96, -106, -92, -134, -112, -65, -65, -104, -136]],
};
/** Kanat çırpma: uçarken hızlı, burnunda dururken ağır. */
export const FLAP: Track = [[0], [1]];
for (let at = 0, open = false; at < 1; open = !open) {
  at = Math.min(1, at + (at > 0.75 && at < 0.87 ? 0.034 : 0.0125));
  FLAP[0].push(at);
  FLAP[1].push(open ? 1 : 0.3);
}
/** Gözler başın ortasından (0,-77) kelebeğe bakar; en çok `reach` birim kayar. */
export function gaze(reach = 3.4): { x: Track; y: Track } {
  const [at, x] = smooth(FLIGHT.x);
  const y = smooth(FLIGHT.y)[1];
  const look = (i: number) => {
    const [dx, dy] = [x[i], y[i] + 77];
    const far = Math.hypot(dx, dy) || 1;
    // Baştan ve sonda düz bakışa döner.
    const on = Math.min(1, at[i] / 0.1, (1 - at[i]) / 0.06) * reach;
    return [(dx / far) * on, (dy / far) * on];
  };
  return { x: [at, at.map((_, i) => look(i)[0])], y: [at, at.map((_, i) => look(i)[1])] };
}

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
