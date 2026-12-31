import type { SearchResult } from "@momenta/shared";
import { useState } from "react";

import type { OwnDub } from "@/components/own-video-dub";
import type { TimedOverlay } from "@/components/timed-overlays";
import type { VoiceTake } from "@/components/voice-recorder";
import { DEFAULT_CAPTION, type CaptionStyle } from "@/lib/meme-fx";

export interface Draft {
  /** GIF'te klasik üst / alt yazı. */
  top: string;
  bottom: string;
  /** Kesitin yazısı (videonun üstünde yorum gibi; oynatıcının dışında gösterilir). */
  caption: string;
  captionStyle: CaptionStyle;
  /** Kesitte videonun kendi sesi (kapatılmadıkça açık). */
  clipSound: boolean;
  /** Videolu memede (kesit / kendi videon) zamanlı yazılar ve kapak seçimi. */
  overlays: TimedOverlay[];
  cover: number;
  /** Kendi videon: galeriden video + seslendirme. */
  own: OwnDub | null;
  voice: VoiceTake | null;
  /** İçerik sayfasından gelinmediyse (Sizden gelenler) bağlanan içerik. */
  linked: SearchResult | null;
}

/** Paylaşımın doldurulan alanları; `patch` yalnızca verilenleri değiştirir. */
export function useDraft(voice: VoiceTake | null) {
  const [draft, setDraft] = useState<Draft>(() => ({
    top: "",
    bottom: "",
    caption: "",
    captionStyle: DEFAULT_CAPTION,
    clipSound: true,
    overlays: [],
    cover: 0,
    own: null,
    voice,
    linked: null,
  }));
  return { draft, patch: (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p })) };
}
export type PatchDraft = ReturnType<typeof useDraft>["patch"];
