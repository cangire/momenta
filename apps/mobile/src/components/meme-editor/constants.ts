import type { TKey } from "@/lib/i18n";
import type { MemeImageChoice } from "@/lib/memes";

export const STICKERS = [
  "😂",
  "🔥",
  "💀",
  "😭",
  "👀",
  "❤️",
  "💯",
  "🤡",
  "😎",
  "🙏",
  "🍿",
  "🎮",
  "📚",
  "🎬",
  "⭐",
  "👑",
  "🤯",
  "😡",
  "🥲",
  "👍",
];
export type Mode = "image" | "dub" | "own";
export const MODE_LABEL: Record<Mode, TKey> = {
  image: "memeNew.modeImage",
  dub: "memeNew.modeDub",
  own: "memeNew.modeOwn",
};
export const MODE_ICON = { image: "image-outline", dub: "film-outline", own: "videocam-outline" } as const;
/** Kesit kapağı: YouTube'un hazır kareleri (varsayılan + videonun üç noktası). */
export const YT_COVERS = ["hqdefault", "hq1", "hq2", "hq3"];
/** Kendi videonda kapak: baş / orta / son kare. */
export const OWN_COVERS = [0, 0.5, 1];

export type Picked = MemeImageChoice & {
  local?: { uri: string; mimeType: string };
  blank?: string;
  /** KLIPY GIF'i: yüklenmez, adresi olduğu gibi kullanılır; Klipy'ye paylaşım bildirilir. */
  klipy?: { slug: string; q: string };
};
