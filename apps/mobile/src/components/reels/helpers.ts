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
