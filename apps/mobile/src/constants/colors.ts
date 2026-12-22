import { themeMode } from "@/lib/theme";

/**
 * Gece görünümü ("Salon"): bordo zemin, sıcak turuncu vurgu. Kontrastlar `__tests__/colors.test.ts` ile korunur.
 * Hep koyu kalan ekranlar (Reels gibi siyah zemin) doğrudan bunu kullanır.
 */
export const night = {
  bg: "#1A080D",
  surface: "#2D131B",
  border: "#472631",
  text: "#FBEFEA",
  textMuted: "#CFA5A3",
  textSoft: "#EBD3CE",
  /** Vurgu: yazı, simge, çizgi, ince çubuk. Üstüne yazı gelirse `bg` rengi kullanılır. */
  accent: "#FF7A4F",
  /** Üstünde `text` rengi yazı / simge olan dolgular (düğmeler, rozetler, seçili çipler). */
  accentFill: "#B93C1A",
  /** Vurgulu kutuların hafif renkli zemini; üstündeki yazı `text`. */
  accentSoft: "rgba(255,122,79,0.18)",
  danger: "#FF7D93",
  /** Üstünde `text` rengi yazı olan kırmızı dolgular (rozetler, silme düğmesi). */
  dangerFill: "#C2264B",
  /** Olumlu durum: yazı, simge. */
  ok: "#34D399",
  /** Üstünde `text` rengi yazı olan yeşil dolgu. */
  okFill: "#065F46",
  /** Puan ve uyarı sarısı: yazı, simge. Kapağın üstündeki koyu rozetlerde sabit #FBBF24 kalır. */
  star: "#FBBF24",
  /** Fotoğraf ya da koyu perde üstündeki yazı; iki görünümde de açık. */
  onImage: "#FBEFEA",
  /** Görselin üstüne sayfa renginde perde (üstündeki yazı `text`). */
  shade: "rgba(26,8,13,0.5)",
  veil: "rgba(26,8,13,0.88)",
  /** Geniş ekranda uygulamanın iki yanı. */
  outer: "#0F0407",
};

export type Palette = typeof night;

/** Gündüz görünümü ("Günlük"): nane zemin, koyu yeşil yazı, kiremit vurgu. Dolgular açık; yazıları yine `text`. */
export const day: Palette = {
  bg: "#D9E6DC",
  surface: "#C6D8CB",
  border: "#A3BDAD",
  text: "#10322A",
  textMuted: "#3A5A50",
  textSoft: "#24463C",
  accent: "#9C2F0C",
  accentFill: "#F2946B",
  accentSoft: "rgba(156,47,12,0.12)",
  danger: "#A01238",
  dangerFill: "#F29AA8",
  ok: "#0A5C35",
  okFill: "#86CFA8",
  star: "#6F4700",
  onImage: "#FBEFEA",
  shade: "rgba(217,230,220,0.55)",
  veil: "rgba(217,230,220,0.9)",
  outer: "#C2D3C7",
};

export const colors: Palette = themeMode === "day" ? day : night;
