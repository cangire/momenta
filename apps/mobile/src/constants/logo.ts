import { themeMode } from "@/lib/theme";

/** Uygulama içi logo: gündüz zemininde beyaz yıldız kaybolduğu için ayrı dosya. */
export const LOGO_MARK =
  themeMode === "day" ? require("@/assets/images/logo-mark-day.png") : require("@/assets/images/logo-mark.png");
