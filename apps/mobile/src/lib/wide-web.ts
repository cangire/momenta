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
