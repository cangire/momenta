import { useEffect, useState } from "react";
import { Animated, Easing, Platform } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";
import { shuffled } from "@/lib/shuffled";

/** Patisini yalar, iki ayağının üstünde ekranı tırmalar, mısır kutusunu itip çubuğun kenarından düşürür, kelebek kovalar, havayı koklar, ağzında getirdiği kutuda uyur, esneyip gerinir, minderde hamur yoğurur, yüzünü silip temizlenir; `nuzzle` ve sonrası sevilince (lib/momo-pets.ts). */
export type MomoGesture =
  | "lick"
  | "scratch"
  | "knead"
  | "wash"
  | "push"
  | "chase"
  | "yawn"
  | "sniff"
  | "nuzzle"
  | "cheer"
  | "purr"
  | "paw"
  | "melt"
  | "itch"
  | "sulk"
  | "swat"
  | "hiss"
  | "box";
export const MOMO_GESTURES: MomoGesture[] = [
  "lick",
  "push",
  "chase",
  "sniff",
  "scratch",
  "box",
  "yawn",
  "knead",
  "wash",
];
/** Uyurken yalnızca esner. */
export const SLEEP_GESTURES: MomoGesture[] = ["yawn"];

export const LENGTH: Record<MomoGesture, number> = {
  lick: 4400,
  scratch: 5400,
  knead: 8000,
  wash: 8400,
  push: 5200,
  chase: 9200,
  sniff: 4600,
  yawn: 3800,
  nuzzle: 1800,
  cheer: 2000,
  purr: 2700,
  paw: 2600,
  melt: 2500,
  itch: 2700,
  sulk: 2600,
  swat: 2000,
  hiss: 2200,
  // lib/momo-nap.ts, NAP_SECONDS.
  box: 20500,
};
/** İlk jest sayfa açıldıktan bu kadar sonra, sonrakiler bu arayla: arada bir, dikkat dağıtmadan. */
export const FIRST_MS = 5000;
export const EVERY_MS = 25_000;

/** Sıra sayfalar arasında sürer: yoksa kısa ziyaretlerde hep ilk jest görülür. */
const rounds = new Map<MomoGesture[], () => MomoGesture>();
export function resetGestures() {
  rounds.clear();
}
function nextGesture(gestures: MomoGesture[]): MomoGesture {
  if (!rounds.has(gestures)) rounds.set(gestures, shuffled(gestures));
  return rounds.get(gestures)!();
}

/** Karışık sırayla ve arada bir oynayan jest; `at` jestin başından sonuna 0 → 1. Liste boşsa ya da hareket azaltıldıysa yok. */
export function useMomoGesture(gestures?: MomoGesture[]): { gesture: MomoGesture | null; at: Animated.Value } {
  const still = useReducedMotion();
  const [gesture, setGesture] = useState<MomoGesture | null>(null);
  const [at] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still || !gestures?.length) return;
    let timer: ReturnType<typeof setTimeout>;
    const play = () => {
      const next = nextGesture(gestures);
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
const FLAT: Track = [
  [0, 1],
  [0, 0],
];
interface Moves {
  /** Baş boyundan eğilir (derece). */
  head: Track;
  /** Beden oturduğu yerden eğilir (derece; eksi patinin yanına). */
  body: Track;
  /** Başı yukarı (eksi) ya da aşağı kayar (tuval birimi). */
  nod?: Track;
  /** Gerinince boyu uzar (kat). */
  stretch?: Track;
}

/** Başın ve bedenin hareketi; kol: components/momo-arm.tsx. */
export const MOVES: Record<MomoGesture, Moves> = {
  // Pati ağza çıkar, baş dört kez iner kalkar.
  lick: {
    head: [
      [0, 0.08, 0.18, 0.26, 0.35, 0.44, 0.53, 0.62, 0.71, 0.82, 1],
      [0, -3, -5, 1, -5, 1, -5, 1, -5, 0, 0],
    ],
    body: [
      [0, 1],
      [0, 0],
    ],
  },
  // Çömelip arka ayaklarının üstünde doğrulur, çeken patisine doğru eğilir. Anları: lib/momo-stand.ts.
  scratch: {
    head: [
      [0, 0.16, 0.27, 0.365, 0.46, 0.555, 0.65, 0.745, 0.9, 1],
      [0, 0, -3, 3, -3, 3, -3, 3, 0, 0],
    ],
    body: [
      [0, 0.16, 0.27, 0.365, 0.46, 0.555, 0.65, 0.745, 0.88, 1],
      [0, 0, -1.6, 1.6, -1.6, 1.6, -1.6, 1.6, 0, 0],
    ],
    stretch: [
      [0, 0.06, 0.15, 0.2, 0.82, 0.91, 0.95, 1],
      [1, 0.93, 1.04, 1, 1, 0.94, 1.01, 1],
    ],
  },
  // Patisini yalar, onunla yüzünü siler, sonra başını eğip göğsünü yalar. Kol: momo-arm.tsx.
  wash: {
    head: [
      [0, 0.06, 0.14, 0.18, 0.22, 0.26, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.68, 0.77, 0.83, 0.89, 0.96, 1],
      [0, -2, -5, 0, -5, 0, -5, -14, -7, -14, -7, -14, -7, 0, 6, -5, 6, 0, 0],
    ],
    body: FLAT,
    nod: [
      [0, 0.1, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.68, 0.74, 0.77, 0.8, 0.83, 0.86, 0.89, 0.95, 1],
      [0, 0, 0, 9, 4, 9, 4, 9, 4, 0, 13, 17, 11, 17, 11, 17, 0, 0],
    ],
  },
  // Gözlerini yumar, patileri basarken başı usulca sallanır. Anları: lib/momo-knead.ts.
  knead: {
    head: [
      [0, 0.16, 0.24, 0.37, 0.5, 0.63, 0.76, 0.9, 1],
      [0, 0, -4, 4, -4, 4, -4, 0, 0],
    ],
    body: FLAT,
    nod: [
      [0, 0.16, 0.24, 0.3, 0.37, 0.43, 0.5, 0.56, 0.63, 0.69, 0.76, 0.9, 1],
      [0, 0, 2.5, 0.5, 2.5, 0.5, 2.5, 0.5, 2.5, 0.5, 2.5, 0, 0],
    ],
  },
  // Patisini uzatırken başını yana eğer.
  paw: {
    head: [
      [0, 0.2, 0.8, 1],
      [0, 8, 8, 0],
    ],
    body: [
      [0, 1],
      [0, 0],
    ],
  },
  // Kutuyu usulca iterken ona doğru eğilir, düşerken arkasından bakar. Kutu: components/momo-popcorn.tsx.
  push: {
    head: [
      [0, 0.1, 0.36, 0.42, 0.56, 0.6, 0.64, 0.7, 0.78, 0.86, 0.95, 1],
      [0, -5, -5, -3, -8, -5, -8, -8, -12, -12, 0, 0],
    ],
    body: [
      [0, 0.12, 0.42, 0.56, 0.6, 0.64, 0.76, 0.86, 0.96, 1],
      [0, -0.5, -1, -2.2, -1.5, -2.4, -2, -2, 0, 0],
    ],
  },
  // Kelebeği izler, iki kez uzanıp kaçırır; burnuna konunca burnu gıdıklanır, başını geriye atıp hapşırır.
  chase: {
    head: [
      [0, 0.099, 0.248, 0.297, 0.38, 0.463, 0.512, 0.57, 0.619, 0.76, 0.83, 0.85, 0.88, 0.92, 0.97, 1],
      [0, -7, -5, -9, -6, -4, 2, 5, 0, 2, 7, -4, -2, -7, -6, 0],
    ],
    body: [
      [0, 0.182, 0.24, 0.289, 0.363, 0.438, 0.487, 0.578, 1],
      [0, 0, 1, -2.4, -0.5, 0.5, -2, 0, 0],
    ],
    nod: [
      [0, 0.7, 0.76, 0.8, 0.835, 0.85, 0.88, 0.92, 1],
      [0, 0, -1, -2, -5, 8, 5, 0, 0],
    ],
    stretch: [
      [0, 0.7, 0.76, 0.8, 0.835, 0.85, 0.88, 0.91, 0.94, 1],
      [1, 1, 1.02, 1.03, 1.07, 0.88, 0.93, 1.02, 1, 1],
    ],
  },
  // Burnunu bir yana, sonra öbür yana uzatıp havayı koklar.
  sniff: {
    head: [
      [0, 0.12, 0.42, 0.54, 0.84, 1],
      [0, -10, -10, 9, 9, 0],
    ],
    body: FLAT,
    nod: [
      [0, 0.12, 0.2, 0.28, 0.36, 0.42, 0.54, 0.62, 0.7, 0.78, 0.84, 1],
      [0, -3, -5, -3, -5, -3, -1, 1, -1, 1, -1, 0],
    ],
  },
  // Sevilince: gövde hep yerde kalır (altı çizili değil), baş ve boy oynar. Başını avuca iki yana sürter.
  nuzzle: {
    head: [
      [0, 0.18, 0.4, 0.62, 0.8, 1],
      [0, -14, 13, -12, 8, 0],
    ],
    body: FLAT,
    stretch: [
      [0, 0.12, 0.3, 0.5, 0.7, 1],
      [1, 0.93, 1.03, 0.97, 1.02, 1],
    ],
  },
  // Doğrulup iki patisini havaya kaldırır (momo-arm.tsx).
  cheer: {
    head: [
      [0, 0.2, 0.36, 0.52, 0.68, 0.88, 1],
      [0, -5, 5, -5, 5, 0, 0],
    ],
    body: FLAT,
    stretch: [
      [0, 0.1, 0.24, 0.36, 0.48, 0.6, 0.72, 0.9, 1],
      [1, 0.92, 1.08, 1.02, 1.08, 1.02, 1.08, 0.98, 1],
    ],
  },
  // Derin derin soluklanır.
  purr: {
    head: [
      [0, 0.25, 0.5, 0.75, 1],
      [0, 4, -2, 4, 0],
    ],
    body: FLAT,
    stretch: [
      [0, 0.2, 0.4, 0.6, 0.8, 1],
      [1, 1.05, 0.98, 1.05, 0.98, 1],
    ],
  },
  // Başını sevilen yana bırakır, orada kalır.
  melt: {
    head: [
      [0, 0.24, 0.42, 0.58, 0.76, 1],
      [0, 17, 14, 18, 16, 0],
    ],
    body: FLAT,
    stretch: [
      [0, 0.24, 0.76, 1],
      [1, 0.94, 0.94, 1],
    ],
  },
  // Kulağını uzatır, kaşıyan ele iki kez usulca sürter.
  itch: {
    head: [
      [0, 0.24, 0.42, 0.6, 0.78, 1],
      [0, -14, -8, -14, -9, 0],
    ],
    body: FLAT,
    stretch: [
      [0, 0.24, 0.42, 0.6, 0.78, 1],
      [1, 1.04, 1.01, 1.04, 1.01, 1],
    ],
  },
  // Kutuyu ağzında getirir, içinde yan yatıp uyur; uyanınca gerinip silkelenir, dışarı atlar, kutuyu itip çubuktan düşürür. Yolu ve duruşları: lib/momo-nap.ts.
  box: { head: FLAT, body: FLAT },
  // Kızınca: başını öbür yana çevirir, omuz silker gibi çöker.
  sulk: {
    head: [
      [0, 0.18, 0.8, 1],
      [0, 13, 13, 0],
    ],
    body: FLAT,
    nod: [
      [0, 0.18, 0.8, 1],
      [0, -3, -3, 0],
    ],
    stretch: [
      [0, 0.14, 0.34, 0.5, 1],
      [1, 1.05, 0.96, 1, 1],
    ],
  },
  // İki kez pati atar (momo-arm.tsx), her vuruşta başı öne iner.
  swat: {
    head: [
      [0, 0.2, 0.32, 0.46, 0.58, 0.8, 1],
      [0, 6, -5, 5, -5, 0, 0],
    ],
    body: FLAT,
    nod: [
      [0, 0.2, 0.32, 0.46, 0.58, 0.8, 1],
      [0, -3, 3, -2, 3, 0, 0],
    ],
  },
  // Kabarır, başını öne uzatıp tıslar.
  hiss: {
    head: [
      [0, 0.2, 0.7, 1],
      [0, -4, -4, 0],
    ],
    body: FLAT,
    nod: [
      [0, 0.14, 0.26, 0.7, 0.9, 1],
      [0, -4, 4, 4, 0, 0],
    ],
    stretch: [
      [0, 0.16, 0.7, 0.9, 1],
      [1, 1.1, 1.08, 1, 1],
    ],
  },
  // Başını geriye atıp ağzını açar, boyu uzar.
  yawn: {
    head: [
      [0, 0.12, 0.38, 0.62, 0.82, 1],
      [0, -2, 9, 9, 0, 0],
    ],
    body: [
      [0, 1],
      [0, 0],
    ],
    stretch: [
      [0, 0.12, 0.4, 0.62, 0.8, 0.88, 1],
      [1, 0.97, 1.07, 1.07, 0.97, 1, 1],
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

/** Yer çekimi: hız düzenli artar. `up` ilk hız (yukarı), `down` süre sonundaki düşüş. */
export function fall(from: number, to: number, down: number, up = 0): Track {
  const steps = 10;
  const at = Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
  const y = at.map((_, i) => (down + up) * (i / steps) ** 2 - up * (i / steps));
  return [
    [0, ...at, 1],
    [0, ...y, y[steps]],
  ];
}
