import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { AnimKey, BubbleKey, BubbleShape } from "@/lib/meme-fx";

/**
 * Videolu memelerde zamanlı yazı / çıkartma (Üretici editörü). Konum ve boyut kutuya oranla (0–1); zaman,
 * döngünün başından itibaren saniye.
 */
export interface TimedOverlay {
  /** "bubble" yalnızca görselli memenin animasyonlu katmanlarında. */
  kind: "text" | "sticker" | "bubble";
  text: string;
  color?: string;
  boxed?: boolean;
  x: number;
  y: number;
  size: number;
  start: number;
  /** 0: zamandan bağımsız (görselli memenin üstünde sürekli oynayan animasyonlu katman). */
  end: number;
  rotation?: number;
  anim?: AnimKey;
  bubble?: BubbleKey;
  shape?: BubbleShape;
}

/** Döngü başından beri geçen süre (sn): `startedAt` değişince sıfırlanır, `paused` iken durur. */
export function useLoopClock(startedAt: number | null, paused: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (startedAt === null || paused) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [startedAt, paused]);
  return startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000);
}

/** O an görünmesi gereken katmanları çizer (dokunmayı engellemez). */
export function TimedOverlays({ overlays, time }: { overlays: TimedOverlay[] | null | undefined; time: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  if (!overlays?.length) return null;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {box.w > 0
        ? overlays
            .filter((o) => time >= o.start && time < o.end)
            .map((o, i) => {
              const px = o.size * box.w;
              const color = o.color ?? "#ffffff";
              return (
                <View
                  key={i}
                  style={[
                    styles.anchor,
                    { left: o.x * box.w - box.w, top: o.y * box.h - box.h, width: box.w * 2, height: box.h * 2 },
                  ]}
                >
                  <Text
                    style={[
                      o.kind === "text" ? styles.text : null,
                      { fontSize: px, lineHeight: px * 1.15, maxWidth: box.w * 0.94 },
                      o.kind === "text"
                        ? o.boxed
                          ? {
                              color: color === "#ffffff" ? "#000" : "#fff",
                              backgroundColor: color,
                              paddingHorizontal: px * 0.3,
                              borderRadius: 6,
                              overflow: "hidden",
                            }
                          : { color, textShadowColor: color === "#000000" ? "#fff" : "#000" }
                        : null,
                    ]}
                  >
                    {o.text}
                  </Text>
                </View>
              );
            })
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: "absolute", alignItems: "center", justifyContent: "center" },
  text: {
    fontWeight: "900",
    textAlign: "center",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
});
