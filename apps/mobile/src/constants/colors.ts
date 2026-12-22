/** Gece görünümü ("Salon"): bordo zemin, sıcak turuncu vurgu. Kontrastlar testle korunur. */
export const colors = {
  bg: "#1A080D",
  surface: "#2D131B",
  border: "#472631",
  text: "#FBEFEA",
  textMuted: "#CFA5A3",
  textSoft: "#EBD3CE",
  /** Vurgu: yazı, simge, çizgi. Üstüne yazı gelirse `bg` rengi kullanılır. */
  accent: "#FF7A4F",
  /** Üstünde `text` rengi yazı / simge olan dolgular (düğmeler, rozetler, seçili çipler): 5,0:1. */
  accentFill: "#B93C1A",
  danger: "#FF7D93",
  /** Üstünde yazı olan kırmızı dolgular (rozetler, silme düğmesi): 5,2:1. */
  dangerFill: "#C2264B",
} as const;
