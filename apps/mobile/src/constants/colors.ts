import { themeMode } from "@/lib/theme";

/**
 * Gece görünümü: gece mavisi zemin, kehribar vurgu. Kontrastlar `__tests__/colors.test.ts` ile korunur.
 * Hep koyu kalan ekranlar (Reels gibi siyah zemin) doğrudan bunu kullanır.
 */
export const night = {
  bg: "#0A1422",
  surface: "#15263C",
  /** Sayfanın üstünde kısa süre duran kutu: `surface` kutuların arasında kaybolmasın. */
  raised: "#21395A",
  border: "#26405F",
  text: "#EEF3FA",
  textMuted: "#9FB4CE",
  textSoft: "#CBD8E8",
  /** Vurgu: yazı, simge, çizgi, ince çubuk. Üstüne yazı gelirse `bg` rengi kullanılır. */
  accent: "#F6B73C",
  /** Üstünde `text` rengi yazı / simge olan dolgular (düğmeler, rozetler, seçili çipler). */
  accentFill: "#8A5A0B",
  /** Vurgulu kutuların hafif renkli zemini; üstündeki yazı `text`. */
  accentSoft: "rgba(246,183,60,0.16)",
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
  onImage: "#EEF3FA",
  /** Görselin üstüne sayfa renginde perde (üstündeki yazı `text`). */
  shade: "rgba(10,20,34,0.5)",
  veil: "rgba(10,20,34,0.88)",
  /** Geniş ekranda uygulamanın iki yanı. */
  outer: "#050B14",
};

export type Palette = typeof night;

/** Gündüz görünümü: açık gri zemin, koyu yazı, kehribar vurgu. Dolgular açık; yazıları yine `text`. */
export const day: Palette = {
  bg: "#ECEFEA",
  surface: "#DCE1D8",
  raised: "#FDFEFC",
  border: "#BBC3B5",
  text: "#191C17",
  textMuted: "#50574B",
  textSoft: "#353B31",
  accent: "#7A4B00",
  accentFill: "#F6B73C",
  accentSoft: "rgba(122,75,0,0.12)",
  danger: "#A01238",
  dangerFill: "#F29AA8",
  ok: "#0A5C35",
  okFill: "#86CFA8",
  star: "#6F4700",
  onImage: "#EEF3FA",
  shade: "rgba(236,239,234,0.55)",
  veil: "rgba(236,239,234,0.9)",
  outer: "#D6DBD1",
};

export const colors: Palette = themeMode === "day" ? day : night;
