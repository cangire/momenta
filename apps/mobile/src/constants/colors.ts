/** Gece görünümü ("Salon"): bordo zemin, sıcak turuncu vurgu. Kontrast oranları bg üstünde ölçüldü. */
export const colors = {
  bg: "#2B0D14",
  surface: "#421B25",
  border: "#5E3340",
  text: "#FBEFEA",
  /** 8,2:1 */
  textMuted: "#CFA5A3",
  textSoft: "#EBD3CE",
  /** Vurgu: yazı, simge, çizgi (7,0:1). Üstüne yazı gelirse `bg` rengi kullanılır (7,0:1). */
  accent: "#FF7A4F",
  /** Üstünde `text` rengi yazı / simge olan dolgular (düğmeler, rozetler, seçili çipler): 5,0:1. */
  accentFill: "#B93C1A",
  danger: "#FF7D93",
  /** Üstünde yazı olan kırmızı dolgular (rozetler, silme düğmesi): 5,2:1. */
  dangerFill: "#C2264B",
} as const;
