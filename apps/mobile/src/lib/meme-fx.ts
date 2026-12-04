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

export type BubbleShape = "speech" | "thought" | "shout" | "whisper" | "box";
export const BUBBLE_SHAPES: { key: BubbleShape; icon: string }[] = [
  { key: "speech", icon: "chatbubble-outline" },
  { key: "thought", icon: "cloud-outline" },
  { key: "shout", icon: "flash-outline" },
  { key: "whisper", icon: "ellipsis-horizontal" },
  { key: "box", icon: "square-outline" },
];
export const isBubbleShape = (v: unknown): v is BubbleShape => BUBBLE_SHAPES.some((b) => b.key === v);

export type BubbleKey = "shock" | "cry" | "lol" | "angry" | "love" | "dead" | "fire" | "sus";
/** Hazır tepkiler: rengi, varsayılan şekli ve yazısı. */
export const BUBBLES: { key: BubbleKey; color: string; shape: BubbleShape; label: TKey }[] = [
  { key: "shock", color: "#facc15", shape: "shout", label: "memeFx.bubble.shock" },
  { key: "lol", color: "#4ade80", shape: "speech", label: "memeFx.bubble.lol" },
  { key: "cry", color: "#60a5fa", shape: "speech", label: "memeFx.bubble.cry" },
  { key: "angry", color: "#f87171", shape: "shout", label: "memeFx.bubble.angry" },
  { key: "love", color: "#f472b6", shape: "thought", label: "memeFx.bubble.love" },
  { key: "dead", color: "#e5e7eb", shape: "speech", label: "memeFx.bubble.dead" },
  { key: "fire", color: "#fb923c", shape: "shout", label: "memeFx.bubble.fire" },
  { key: "sus", color: "#c084fc", shape: "thought", label: "memeFx.bubble.sus" },
];
/** Balon zemin renkleri (elle seçim). */
export const BUBBLE_COLORS = ["#ffffff", "#facc15", "#fb923c", "#f87171", "#f472b6", "#c084fc", "#60a5fa", "#4ade80"];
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

/** Kesit yazı şeridinin görünümü (videonun dışında, üstünde durur). */
export type CaptionFont =
  | "bold"
  | "meme"
  | "outline"
  | "neon"
  | "condensed"
  | "futura"
  | "serif"
  | "didot"
  | "hand"
  | "script"
  | "mono"
  | "comic"
  | "bubbly"
  | "pixel"
  | "note";
export type CaptionAlign = "left" | "center" | "right";
export interface CaptionStyle {
  bg: string;
  font: CaptionFont;
  align: CaptionAlign;
}
export const CAPTION_BGS = [
  "#ffffff",
  "#000000",
  "#1e293b",
  "#facc15",
  "#fb923c",
  "#f87171",
  "#f472b6",
  "#8b5cf6",
  "#60a5fa",
  "#14b8a6",
  "#4ade80",
  "#fef3c7",
];
export const CAPTION_FONTS: CaptionFont[] = [
  "bold",
  "meme",
  "outline",
  "comic",
  "bubbly",
  "neon",
  "condensed",
  "futura",
  "serif",
  "didot",
  "hand",
  "script",
  "note",
  "pixel",
  "mono",
];
export const CAPTION_ALIGNS: CaptionAlign[] = ["left", "center", "right"];
export const DEFAULT_CAPTION: CaptionStyle = { bg: "#ffffff", font: "bold", align: "center" };

/** Sunucudan gelen değeri doğrular; tanınmayan alanlar varsayılana döner. */
export function parseCaptionStyle(v: unknown): CaptionStyle | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return {
    bg: typeof o.bg === "string" && CAPTION_BGS.includes(o.bg) ? o.bg : DEFAULT_CAPTION.bg,
    font: CAPTION_FONTS.includes(o.font as CaptionFont) ? (o.font as CaptionFont) : DEFAULT_CAPTION.font,
    align: CAPTION_ALIGNS.includes(o.align as CaptionAlign) ? (o.align as CaptionAlign) : DEFAULT_CAPTION.align,
  };
}

/** Zemine göre okunur yazı rengi. */
export function captionInk(bg: string) {
  const n = parseInt(bg.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? "#000000" : "#ffffff";
}
