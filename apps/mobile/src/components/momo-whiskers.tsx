import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import type { CatMood } from "@/lib/momo";
import { LOOP_NATIVE, type MomoGesture, type Track, useWave } from "@/lib/momo-gesture";
import {
  actBend,
  idleBend,
  LINKS,
  PINNED,
  ROUND,
  TROT_MS,
  trotBend,
  WHISKERS,
  type WhiskerSide,
} from "@/lib/momo-whiskers";

/** Kuyruk gibi (momo-tail.tsx): dört kat büyük çizilip küçültülür, iç içe eklemlerle kıvrılır. */
const SCALE = 4;
const BOX = 40;
const LINE = "#4A2A0C";
/** Koyu zeminde de görünsün diye çizginin çevresi açık renktir. */
const HALO = "#C99A62";
/** Uca doğru incelir. */
const THICK = [4.8, 4.2, 3.4, 2.6];
const EDGE = 1.6;

type Turn = { rotate: Animated.AnimatedInterpolation<string> };
type Turns = (w: number, link: number) => Turn[];
const turn = (value: Animated.Value, [inputRange, degrees]: Track): Turn => ({
  // Çizim sağ yana göredir; y aşağı büyüdüğü için yukarı eksi açıdır.
  rotate: value.interpolate({ inputRange, outputRange: degrees.map((d) => `${-d}deg`) }),
});

/** Bir yanın üç bıyığı; sol yan sağın aynasıdır. */
function Whiskers({ side, size, turns }: { side: WhiskerSide; size: number; turns: Turns }) {
  const chain = (w: number, link: number): React.ReactNode => {
    if (link === LINKS) return null;
    const { length, rise, curl } = WHISKERS[w];
    const long = length * SCALE;
    const t = THICK[link];
    return (
      <Animated.View
        style={[
          styles.box,
          {
            left: link ? long : 0,
            transform: [{ rotate: `${-(link ? curl : rise)}deg` }, ...turns(w, link)],
          },
        ]}
      >
        <View style={[styles.halo, { top: BOX / 2 - t / 2 - EDGE, width: long + t, height: t + EDGE * 2 }]} />
        {chain(w, link + 1)}
        <View style={[styles.line, { top: (BOX - t) / 2, width: long + t, height: t, borderRadius: t / 2 }]} />
      </Animated.View>
    );
  };
  return (
    <View testID={`momo-whiskers-${side}`} style={[styles.fill, side === "left" && styles.mirror]}>
      {WHISKERS.map(({ x, y }, w) => (
        <View
          key={y}
          style={[
            styles.box,
            {
              left: ((x + 73) / 146) * size - BOX / 2,
              top: ((y - 78 + 142) / 146) * size - BOX / 2,
              transform: [{ scale: size / (146 * SCALE) }],
            },
          ]}
        >
          {chain(w, 0)}
        </View>
      ))}
    </View>
  );
}

interface Props {
  mood: CatMood;
  gesture: MomoGesture | null;
  at: Animated.Value;
  size: number;
  still: boolean;
}

/** Momo'nun bıyıkları: her biri ayrı seğirir ve kıvrılır, burnu, ağzı ve başıyla birlikte oynar, kızınca geriye yatar. */
export function MomoWhiskers({ mood, gesture, at, size, still }: Props) {
  const wave = useWave(ROUND[mood], still);
  const [flat] = useState(() => new Animated.Value(0));
  const pinned = mood === "cross" ? 1 : 0;
  useEffect(() => {
    Animated.timing(flat, { toValue: pinned, duration: still ? 0 : 160, useNativeDriver: LOOP_NATIVE }).start();
  }, [flat, pinned, still]);
  return (["left", "right"] as const).map((side) => (
    <Whiskers
      key={side}
      side={side}
      size={size}
      turns={(w, link) => [
        turn(flat, [
          [0, 1],
          [0, PINNED[link]],
        ]),
        turn(wave, idleBend(mood, side, w, link)),
        turn(at, actBend(gesture, side, w, link)),
      ]}
    />
  ));
}

/** Dönen başın bir yanındaki bıyıklar (momo-side.tsx): yürürken adımlarıyla yaylanır. */
export function TrotWhiskers({ side, size }: { side: WhiskerSide; size: number }) {
  const step = useWave(TROT_MS, false);
  return <Whiskers side={side} size={size} turns={(w, link) => [turn(step, trotBend(w, link))]} />;
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
  mirror: { transform: [{ scaleX: -1 }] },
  box: { position: "absolute", top: 0, width: BOX, height: BOX },
  halo: { position: "absolute", left: BOX / 2, backgroundColor: HALO, borderRadius: 4 },
  line: { position: "absolute", left: BOX / 2, backgroundColor: LINE },
});
