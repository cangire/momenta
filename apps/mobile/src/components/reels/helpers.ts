import type { MediaType } from "@momenta/shared";
import type Ionicons from "@expo/vector-icons/Ionicons";
import type { FlatListProps } from "react-native";

import type { Reel } from "@/lib/reels";

export const SOURCE_ICON: Record<Reel["source"], keyof typeof Ionicons.glyphMap> = {
  for_you: "sparkles",
  upcoming: "rocket",
  popular: "flame",
  creation: "color-palette",
  book: "book",
};

export type OnViewable = NonNullable<FlatListProps<Reel>["onViewableItemsChanged"]>;

/** YouTube kapak resmi (video yüklenirken gösterilir). */
export const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
/** Büyük (16:9) kapak: tam ekranda duraklatınca. */

export const mediaTypeOf = (r: Reel): MediaType => (r.type === "creation" ? "movie" : r.type);

/**
 * Parmak kalkınca gidilecek sayfa: iOS hedefi verir (targetContentOffset). Vermezse (Android) başlanan sayfadan
 * sayfanın %15'inden fazla kaydırıldıysa o yönde bir sonraki / önceki, değilse başlanan sayfa.
 */
export function releaseTarget(y: number, startIndex: number, targetY: number | undefined, pageH: number, last: number) {
  const clamp = (i: number) => Math.min(Math.max(i, 0), Math.max(last, 0));
  if (targetY != null) return clamp(Math.round(targetY / pageH));
  const moved = y - startIndex * pageH;
  if (Math.abs(moved) > pageH * 0.15) return clamp(startIndex + Math.sign(moved));
  return clamp(startIndex);
}

/**
 * Kısa videonun en büyük genişliği: iki yanda kaydırma ve önceki / sonraki okları için boşluk kalır (normalde ~%18,
 * tam ekranda ~%9 her yanda; oklar 30 pt).
 */
export const tallMaxWidth = (pageW: number, full: boolean) => pageW * (full ? 0.82 : 0.64);
