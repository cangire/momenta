import type { MediaType } from "@momenta/shared";
import { useEffect, useState } from "react";

import { onMomoMoment } from "@/lib/momo-moment";
import { supabase } from "@/lib/supabase";
import type { Season } from "@/lib/supporter-theme";

/** Momo'nun bitirdiğin şeye göre taktığı: 3B gözlük, okuma gözlüğü ya da kulaklık. */
export type MomoGear = "cinema" | "reading" | "headphones";

const GEAR: Record<MediaType, MomoGear> = {
  movie: "cinema",
  tv: "cinema",
  anime: "cinema",
  youtube: "cinema",
  book: "reading",
  novel: "reading",
  manga: "reading",
  comic: "reading",
  article: "reading",
  music: "headphones",
  podcast: "headphones",
  audiobook: "headphones",
  game: "headphones",
};
export const gearFor = (type: MediaType): MomoGear => GEAR[type];

/** Takılınca destekçinin şapkası da sığıyor mu: yaz gözlüğü gözlükle, bütün şapkalar kulaklıkla çakışır. */
export const hatFits = (season: Season, gear: MomoGear | null): boolean =>
  !gear || (gear !== "headphones" && season !== "summer");

let lastFinished: string | null = null;
onMomoMoment((m) => {
  if (m.kind === "completed") lastFinished = m.mediaId;
});

/** Ana sayfada sevinirken en son bitirdiğin içeriğe göre takar; türü okunamazsa bir şey takmaz. */
export function useFinishedGear(happy: boolean): MomoGear | null {
  const id = happy ? lastFinished : null;
  const [found, setFound] = useState<{ id: string; gear: MomoGear } | null>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    supabase
      .from("media_items")
      .select("type")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (data && !cancelled) setFound({ id, gear: gearFor(data.type as MediaType) });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);
  return found && found.id === id ? found.gear : null;
}
