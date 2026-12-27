import { useState } from "react";

import type { FilterKey } from "@/lib/editor-presets";
import type { CropRegion } from "@/lib/meme-fx";

import type { Picked } from "./constants";

/** Görselin görünümü (Üretici): filtre, çerçeve, kırpma oranı ve serbest kırpma. */
export function useLook(picked: Picked | null) {
  const [filter, setFilter] = useState<FilterKey>("none");
  const [frame, setFrame] = useState<string | null>(null);
  const [crop, setCrop] = useState<number | null>(null);
  const [cropEditing, setCropEditing] = useState(false);
  // Serbest kırpma (yapay zekâ ya da kırpma kutusu): seçili görsele ait; görsel değişince geçersiz.
  const [regionFor, setRegionFor] = useState<{ url: string; r: CropRegion } | null>(null);
  const region = picked && !picked.blank && regionFor?.url === picked.url ? regionFor.r : null;

  return {
    filter,
    setFilter,
    frame,
    setFrame,
    crop,
    setCrop,
    cropEditing,
    setCropEditing,
    region,
    setRegion: (r: CropRegion | null) => setRegionFor(r && picked ? { url: picked.url, r } : null),
    aspect: region && picked ? (picked.aspect * region.w) / region.h : (crop ?? picked?.aspect ?? 1),
  };
}
export type Look = ReturnType<typeof useLook>;
