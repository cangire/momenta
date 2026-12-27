import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { trackEvent, type UsageEvent } from "@/lib/usage";

/**
 * Ekranların içeriğinin kaç saniyede geldiği. Kimlikle ilişkilendirilmez: süre dilimlere ayrılır ve özellik sayacıyla
 * (lib/usage) yalnızca "bugün şu ekran şu dilimde kaç kez açıldı" sayılır (`open:library:700`).
 */
const BUCKETS = [300, 700, 1500, 3000, 6000] as const;
/** Son dilim: 6 saniyeden uzun. */
const SLOWEST = "slow";
/** Bundan uzunu ölçüm değildir (telefon uykuya geçti, bağlantı koptu). */
const MAX_MS = 60_000;

export type MeasuredScreen = "home" | "feed" | "library" | "media" | "calendar" | "discover";

export function openEventName(screen: MeasuredScreen, ms: number): string {
  return `open:${screen}:${BUCKETS.find((b) => ms < b) ?? SLOWEST}`;
}

/**
 * Ekran ilk kez içerikle dolunca süreyi sayar (`ready`: içerik geldi). Açılış başına bir kez; sekmeler açık kaldığı için
 * onlarda uygulama açılışı başına bir kez. Beklerken uygulamadan çıkıldıysa sayılmaz.
 */
export function useOpenTime(screen: MeasuredScreen, ready: boolean) {
  const [start] = useState(() => performance.now());
  const done = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") done.current = true;
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    const ms = performance.now() - start;
    if (ms < MAX_MS) trackEvent(openEventName(screen, ms));
  }, [ready, screen, start]);
}

export interface ScreenSpeed {
  screen: string;
  total: number;
  /** Açılışların en az yarısı bu süreden kısa (ms); null: 6 saniyeden uzun. */
  half: number | null;
  /** 3 saniyeden uzun sürenlerin yüzdesi. */
  slowPercent: number;
}

/** Sayaçlardan ekran başına özet, en yavaş önce. */
export function screenSpeeds(events: UsageEvent[]): ScreenSpeed[] {
  const byScreen = new Map<string, Map<string, number>>();
  for (const e of events) {
    const m = e.event.match(/^open:([a-z]+):(\d+|slow)$/);
    if (!m) continue;
    const counts = byScreen.get(m[1]) ?? new Map<string, number>();
    counts.set(m[2], Number(e.total));
    byScreen.set(m[1], counts);
  }
  return [...byScreen]
    .map(([screen, counts]) => {
      const total = [...counts.values()].reduce((a, b) => a + b, 0);
      let seen = 0;
      const half = BUCKETS.find((b) => (seen += counts.get(String(b)) ?? 0) * 2 >= total) ?? null;
      const slow = (counts.get("6000") ?? 0) + (counts.get(SLOWEST) ?? 0);
      return { screen, total, half, slowPercent: total ? Math.round((slow / total) * 100) : 0 };
    })
    .sort((a, b) => b.slowPercent - a.slowPercent || (b.half ?? Infinity) - (a.half ?? Infinity));
}
