import { Platform, useWindowDimensions } from "react-native";

/** Bilgisayar düzeni bu genişlikten itibaren (web): sekmeler sol menüye geçer, içerik ortalanır. */
export const WIDE_MIN_WIDTH = 900;
/** Bilgisayar düzeninde uygulamanın en fazla genişliği (sol menü dahil). */
export const WIDE_MAX_WIDTH = 1100;
/** Sol menünün genişliği. */
export const SIDEBAR_WIDTH = 220;

export const isWideWeb = (os: string, width: number) => os === "web" && width >= WIDE_MIN_WIDTH;

/** Web'de geniş pencere mi (bilgisayar düzeni)? Telefonda ve dar pencerede false. */
export function useWideWeb(): boolean {
  const { width } = useWindowDimensions();
  return isWideWeb(Platform.OS, width);
}

export const tabletSize = (os: string, pad: boolean, width: number, height: number) =>
  (os === "ios" && pad) || (os === "android" && Math.min(width, height) >= 600);

/** Tabletin dar penceresinde menü alta döner. Yatay telefon geniş olsa da kısa kenarı küçüktür. */
export function hasSideTabs(os: string, pad: boolean, width: number, height: number) {
  const tablet = tabletSize(os, pad, width, height);
  return isWideWeb(os, width) || (tablet && width >= WIDE_MIN_WIDTH);
}

export function useSideTabs(): boolean {
  const { width, height } = useWindowDimensions();
  return hasSideTabs(Platform.OS, Platform.OS === "ios" && Platform.isPad, width, height);
}
