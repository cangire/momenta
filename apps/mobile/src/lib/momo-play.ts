import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing } from "react-native";

import { EVERY_MS, FIRST_MS, LENGTH, type MomoGesture } from "@/lib/momo-gesture";
import { useReducedMotion } from "@/lib/reduced-motion";
import { shuffled } from "@/lib/shuffled";

/** Jestin resimleri: kaçı bekleniyor, hepsi gelince ne olur, biri hata verirse ne olur. */
interface Gate {
  waiting: number;
  begin: (() => void) | null;
  skip: (() => void) | null;
}

/** Sıra sayfalar arasında sürer: yoksa kısa ziyaretlerde hep ilk jest görülür. */
const rounds = new Map<MomoGesture[], () => MomoGesture>();
export function resetGestures() {
  rounds.clear();
}
function nextGesture(gestures: MomoGesture[]): MomoGesture {
  if (!rounds.has(gestures)) rounds.set(gestures, shuffled(gestures));
  return rounds.get(gestures)!();
}

/**
 * Karışık sırayla ve arada bir oynayan jest; `at` jestin başından sonuna 0 → 1. Liste boşsa ya da hareket azaltıldıysa yok.
 * Jest, onunla beliren resimler (components/gesture-image.tsx) `hold` ile bildirip yüklenene kadar başında bekler;
 * eksikle başlamaz, yoksa gövdesi boş kalır. Resim hata verirse o jest atlanır. Momo bu sırada oturur.
 */
export function useMomoGesture(gestures?: MomoGesture[]) {
  const still = useReducedMotion();
  const [gesture, setGesture] = useState<MomoGesture | null>(null);
  const [at] = useState(() => new Animated.Value(0));
  const gate = useRef<Gate>({ waiting: 0, begin: null, skip: null });
  const hold = useCallback(() => {
    let held = true;
    gate.current.waiting++;
    return (failed = false) => {
      if (!held) return;
      held = false;
      if (failed) gate.current.skip?.();
      if (!--gate.current.waiting) gate.current.begin?.();
    };
  }, []);

  useEffect(() => {
    if (still || !gestures?.length) return;
    const { current } = gate;
    let timer: ReturnType<typeof setTimeout>;
    const play = () => {
      const next = nextGesture(gestures);
      at.setValue(0);
      current.skip = () => {
        current.begin = current.skip = null;
        setGesture(null);
        timer = setTimeout(play, EVERY_MS);
      };
      current.begin = () => {
        current.begin = current.skip = null;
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
      setGesture(next);
    };
    timer = setTimeout(play, FIRST_MS);
    return () => {
      clearTimeout(timer);
      current.begin = current.skip = null;
      at.stopAnimation();
      setGesture(null);
    };
  }, [still, gestures, at]);
  // Bekleyecek resmi olmayan jest hemen başlar.
  useEffect(() => {
    if (gesture && !gate.current.waiting) gate.current.begin?.();
  }, [gesture]);

  return { gesture, at, hold };
}
