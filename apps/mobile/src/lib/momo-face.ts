import { SNEEZE } from "@/lib/momo-flight";
import { type MomoGesture, smooth, type Track } from "@/lib/momo-gesture";

/** Sıkılan gözlerin göründüğü anlar ve ağzın açıklığı: esnerken ağır ağır, hapşırırken bir anda. */
const OPENING = [0, 0.12, 0.36, 0.62, 0.78, 1];
/** Kutuda uyanınca gerinirken esner (lib/momo-nap.ts). */
const WAKING = [0, 0.5939, 0.6236, 0.6491, 0.6618, 1];
const SNEEZING = [0, 0.785, SNEEZE - 0.015, SNEEZE, 0.885, 0.905, 1];
export const SQUINT: Partial<Record<MomoGesture, { shut: number[]; wide: Track; tall: Track }>> = {
  yawn: {
    shut: [0, 0.1, 0.118, 0.78, 0.798, 1],
    wide: smooth([OPENING, [0.5, 0.5, 1, 1, 0.5, 0.5]]),
    tall: smooth([OPENING, [0.1, 0.1, 1, 1, 0.1, 0.1]]),
  },
  box: {
    shut: [0, 0.5939, 0.5982, 0.6576, 0.6618, 1],
    wide: smooth([WAKING, [0.5, 0.5, 1, 1, 0.5, 0.5]]),
    tall: smooth([WAKING, [0.1, 0.1, 1, 0.9, 0.1, 0.1]]),
  },
  chase: {
    shut: [0, 0.785, 0.793, 0.905, 0.913, 1],
    wide: smooth([SNEEZING, [0.4, 0.4, 0.55, 0.9, 0.8, 0.4, 0.4]]),
    tall: smooth([SNEEZING, [0.1, 0.1, 0.35, 0.8, 0.65, 0.1, 0.1]]),
  },
};
/** Gözlerin kapandığı ve açıldığı anlar: göz kırpar gibi çabuk. */
export const ASLEEP: Partial<Record<MomoGesture, number[]>> = {
  knead: [0, 0.17, 0.18, 0.84, 0.85, 1],
  lick: [0, 0.09, 0.106, 0.82, 0.836, 1],
  box: [0, 0.2461, 0.2503, 0.5982, 0.6024, 1],
};
/** Tıslarken ağzın açıldığı an ve büyüklüğü. */
const HISSING = [0, 0.18, 0.26, 0.66, 0.76, 1];
export const HISS = {
  shown: [0, 0.18, 0.181, 0.75, 0.751, 1],
  wide: smooth([HISSING, [0.6, 0.6, 1.05, 1, 0.6, 0.6]]),
  tall: smooth([HISSING, [0.15, 0.15, 0.75, 0.65, 0.15, 0.15]]),
};
