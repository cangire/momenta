import { useEffect, useState } from "react";
import { Animated, type ImageSourcePropType, StyleSheet } from "react-native";

import { TWITCHES } from "@/components/momo-nose";
import type { CatMood } from "@/lib/momo";
import { SQUINT } from "@/lib/momo-face";
import { SNEEZE } from "@/lib/momo-flight";
import { LOOP_NATIVE, type MomoGesture, smooth, type Track, useWave } from "@/lib/momo-gesture";

/** Bıyıkların ağzının yanındaki dibi: scripts/momo-kedi.mjs tuvalinde (±13,-60). `up`: ucu yukarı kaldıran dönüş yönü. */
const SIDES: Record<"left" | "right", { source: ImageSourcePropType; origin: (string | number)[]; up: 1 | -1 }> = {
  left: { source: require("@/assets/images/momo/whiskers-left.png"), origin: ["41.1%", "56.2%", 0], up: 1 },
  right: { source: require("@/assets/images/momo/whiskers-right.png"), origin: ["58.9%", "56.2%", 0], up: -1 },
};
/** Kendi kendine seğirme (yukarı doğru derece): ikisi birden çift, sonra sağ, sonra sol tek. Arası kıpırtısız. */
export const WHISKS: Record<"left" | "right", Track> = {
  left: [
    [0, 0.12, 0.135, 0.15, 0.165, 0.185, 0.78, 0.795, 0.815, 1],
    [0, 0, 15, 2, 12, 0, 0, 14, 0, 0],
  ],
  right: [
    [0, 0.12, 0.135, 0.15, 0.165, 0.185, 0.45, 0.465, 0.485, 1],
    [0, 0, 15, 2, 12, 0, 0, 14, 0, 0],
  ],
};
/** Uykuda bir turda tek ve küçük seğirme. */
export const DREAM: Track = [
  [0, 0.5, 0.512, 0.53, 1],
  [0, 0, 7, 0, 0],
];
const ROUND: Record<CatMood, number> = { idle: 9000, happy: 5000, sleep: 14000, cross: 9000 };
/** Kızınca uçları bu kadar aşağı, geriye yatar. */
const PINNED = -20;

const lifted = ([at, value]: Track, degrees: number): Track => [at, value.map((v) => v * degrees)];
/** Ağız açıldıkça yanlara gerilir: kapalı ağzın boyu 0.1. */
const stretched = ([at, tall]: Track): Track => [at, tall.map((v) => ((v - 0.1) / 0.9) * 19)];
const [TICKLE, UP] = smooth(TWITCHES.chase!, 3);
const calm = TICKLE.filter((t) => t < SNEEZE - 0.012);
/** Jestte oynadığı an: koklarken burnuyla titrer, hapşırınca savrulur, esnerken açılır. */
export const ACTS: Partial<Record<MomoGesture, Track>> = {
  sniff: lifted(smooth(TWITCHES.sniff!, 3), 18),
  chase: [
    [...calm, SNEEZE - 0.006, SNEEZE + 0.005, SNEEZE + 0.02, SNEEZE + 0.035, SNEEZE + 0.06, 1],
    [...calm.map((_, i) => UP[i] * 16), -8, 26, -7, 10, 0, 0],
  ],
  yawn: stretched(SQUINT.yawn!.tall),
  box: stretched(SQUINT.box!.tall),
};
const NONE: Track = [
  [0, 1],
  [0, 0],
];

interface Props {
  mood: CatMood;
  gesture: MomoGesture | null;
  at: Animated.Value;
  still: boolean;
  onLoad: (part: string) => void;
}

/** Momo'nun bıyıkları: arada bir seğirir, burnu ve ağzıyla birlikte oynar, kızınca geriye yatar. */
export function MomoWhiskers({ mood, gesture, at, still, onLoad }: Props) {
  const wave = useWave(ROUND[mood], still);
  const [flat] = useState(() => new Animated.Value(0));
  const pinned = mood === "cross" ? 1 : 0;
  useEffect(() => {
    Animated.timing(flat, { toValue: pinned, duration: still ? 0 : 160, useNativeDriver: LOOP_NATIVE }).start();
  }, [flat, pinned, still]);
  const act = (gesture && ACTS[gesture]) || NONE;
  return (["left", "right"] as const).map((side) => {
    const { source, origin, up } = SIDES[side];
    const turn = (value: Animated.Value, [inputRange, degrees]: Track) => ({
      rotate: value.interpolate({ inputRange, outputRange: degrees.map((d) => `${d * up}deg`) }),
    });
    return (
      <Animated.Image
        key={side}
        testID={`momo-whiskers-${side}`}
        source={source}
        fadeDuration={0}
        onLoad={() => onLoad(`whiskers-${side}`)}
        style={[
          styles.fill,
          {
            transformOrigin: origin,
            transform: [
              turn(flat, [
                [0, 1],
                [0, PINNED],
              ]),
              turn(wave, mood === "sleep" ? DREAM : WHISKS[side]),
              turn(at, act),
            ],
          },
        ]}
      />
    );
  });
}

const styles = StyleSheet.create({ fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" } });
