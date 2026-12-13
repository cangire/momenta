import type { MemeLayer } from "@/components/meme-canvas";
import type { TimedOverlay } from "@/components/timed-overlays";
import { isKlipyUrl } from "@/lib/klipy";

/** Paylaşılan memenin üstünde oynayan katman sınırı (memes.overlays kısıtı). */
export const MAX_OVERLAYS = 12;

/**
 * Editör katmanlarını, görsele basılmadan memenin üstünde çizilen katmanlara çevirir. KLIPY GIF'lerinde bütün
 * katmanlar böyle saklanır: GIF kopyalanmaz, orijinal adresinden yüklenir (KLIPY şartı). Fotoğraf katmanı ayrı
 * yükleme ister, bu yüzden dahil değil.
 */
export function layersToOverlays(layers: MemeLayer[]): TimedOverlay[] {
  return layers
    .filter((l) => l.kind !== "image")
    .slice(0, MAX_OVERLAYS)
    .map((l) => ({
      kind: l.kind === "bubble" ? "bubble" : l.kind === "sticker" ? "sticker" : "text",
      text: l.text ?? "",
      color: l.color,
      boxed: l.boxed,
      x: l.x,
      y: l.y,
      size: l.size,
      rotation: Math.round(l.rotation),
      anim: l.anim,
      bubble: l.bubble,
      shape: l.shape,
      start: 0,
      end: 0,
    }));
}

/**
 * "Sen de yap" bir KLIPY GIF'inden yapılmış memede: editör aynı GIF'le açılır (adres değişmeden, kopyalanmadan).
 * KLIPY memesi değilse null.
 */
export function klipyRemixParams(meme: {
  scene?: string | null;
  imageUrl: string;
  aspect: number;
}): { gifSlug: string; gifUrl: string; gifAspect: string; gifQuery: string } | null {
  const slug = meme.scene?.startsWith("klipy:") ? meme.scene.slice("klipy:".length) : "";
  if (!slug || !isKlipyUrl(meme.imageUrl)) return null;
  return { gifSlug: slug, gifUrl: meme.imageUrl, gifAspect: String(meme.aspect), gifQuery: "" };
}
