import type { TKey } from "@/lib/i18n";

/**
 * Meme efektleri: hazır animasyonlar ve abartılı tepki balonları. Yapay zekâ komutu da yalnızca bu anahtarlardan
 * seçer (sunucudaki `meme-ai` aynı listeyi kullanır; birini değiştirirsen ikisini de güncelle).
 */
export type AnimKey = "shake" | "bounce" | "pulse" | "wobble" | "flash" | "float";
export const ANIMS: { key: AnimKey; icon: string }[] = [
  { key: "shake", icon: "pulse-outline" },
  { key: "bounce", icon: "arrow-up-outline" },
  { key: "pulse", icon: "expand-outline" },
  { key: "wobble", icon: "sync-outline" },
  { key: "flash", icon: "flash-outline" },
  { key: "float", icon: "cloud-outline" },
];
export const isAnim = (v: unknown): v is AnimKey => ANIMS.some((a) => a.key === v);

export type BubbleKey = "shock" | "cry" | "lol" | "angry" | "love" | "dead" | "fire" | "sus";
export const BUBBLES: { key: BubbleKey; color: string; label: TKey }[] = [
  { key: "shock", color: "#facc15", label: "memeFx.bubble.shock" },
  { key: "lol", color: "#4ade80", label: "memeFx.bubble.lol" },
  { key: "cry", color: "#60a5fa", label: "memeFx.bubble.cry" },
  { key: "angry", color: "#f87171", label: "memeFx.bubble.angry" },
  { key: "love", color: "#f472b6", label: "memeFx.bubble.love" },
  { key: "dead", color: "#e5e7eb", label: "memeFx.bubble.dead" },
  { key: "fire", color: "#fb923c", label: "memeFx.bubble.fire" },
  { key: "sus", color: "#c084fc", label: "memeFx.bubble.sus" },
];
export const isBubble = (v: unknown): v is BubbleKey => BUBBLES.some((b) => b.key === v);
export const bubbleColor = (key: BubbleKey | undefined) => BUBBLES.find((b) => b.key === key)?.color ?? "#facc15";

/** Kırpma alanı: görselin genişliğine / yüksekliğine oranla (0–1). */
export interface CropRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Alanı görselin içinde ve en az %10 boyutta tutar. */
export function fitRegion(r: CropRegion): CropRegion {
  const w = clamp(r.w, 0.1, 1);
  const h = clamp(r.h, 0.1, 1);
  return { w, h, x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h) };
}

/** Görünen tuvale göre verilmiş alanı (yapay zekâ görüntüyü kırpılmış hâliyle görür) tüm görsele çevirir. */
export function composeRegion(current: CropRegion | null, inner: CropRegion): CropRegion {
  const c = current ?? { x: 0, y: 0, w: 1, h: 1 };
  return fitRegion({ x: c.x + inner.x * c.w, y: c.y + inner.y * c.h, w: inner.w * c.w, h: inner.h * c.h });
}
