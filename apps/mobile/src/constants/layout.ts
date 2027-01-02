import { Platform } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";

/** Sistemin çizdiği başlığın yüksekliği (durum çubuğu hariç). */
const BAR = Platform.OS === "ios" ? 54 : 56;

/** Üstteki boşluğu `top` olan telefonda, saydam başlığın altında kalan içeriğin başlayacağı yer. */
export const headerSpace = (top: number) => Math.max(100, Math.round(top + BAR + 12));

/** Durum çubuğu / çentik yüksekliği: ekranı kaplayan pencerelerin içeriği altına girmesin. */
export const SAFE_TOP = initialWindowMetrics?.insets.top ?? 0;

/** Saydam başlıklı ekranlarda içeriğin üst boşluğu. Sabit sayı yazma: başlık yeni telefonlarda daha uzun. */
export const HEADER_SPACE = headerSpace(SAFE_TOP);
