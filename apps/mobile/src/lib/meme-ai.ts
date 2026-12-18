import type { MemeLayer } from "@/components/meme-canvas";
import { aiErrorMessage } from "@/lib/ai-error";
import { t } from "@/lib/i18n";
import { BUBBLES, composeRegion, isAnim, isBubble, isBubbleShape, type CropRegion } from "@/lib/meme-fx";
import { supabase } from "@/lib/supabase";

/** Sunucunun (meme-ai) döndürdüğü düzenleme adımı; kullanılmayan alanlar null. */
export interface MemeAiOp {
  type: "crop" | "add_text" | "add_sticker" | "add_bubble" | "update" | "remove" | "duplicate" | "front" | "back";
  id: string | null;
  text: string | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  size: number | null;
  rotation: number | null;
  color: string | null;
  boxed: boolean | null;
  bubble: string | null;
  shape?: string | null;
  anim: string | null;
}

// Renk adları → değerler. Değerler bilerek burada sabit (başka modülün dizisine açılışta bağlanmasın; canlı
// yenilemede o modül henüz yüklenmemiş olabiliyor). Yazı renkleri meme-canvas TEXT_COLORS ile, balon renkleri
// meme-fx BUBBLE_COLORS ile aynı.
const COLOR_HEX: Record<string, string> = {
  white: "#ffffff",
  black: "#000000",
  yellow: "#facc15",
  red: "#ef4444",
  green: "#22c55e",
  blue: "#3b82f6",
  purple: "#a855f7",
  pink: "#ec4899",
};

/** Balon zemini için renk adları (balona uygun açık tonlar; siyah yok). */
const BUBBLE_COLORS_BY_NAME: Record<string, string> = {
  white: "#ffffff",
  yellow: "#facc15",
  red: "#f87171",
  pink: "#f472b6",
  purple: "#c084fc",
  blue: "#60a5fa",
  green: "#4ade80",
};

/** Komutu sunucuya gönderir; hata olursa okunur mesajla fırlatır (günlük sınır vb.). */
export async function askMemeAi(input: {
  command: string;
  imageBase64?: string;
  imageUrl?: string;
  aspect: number;
  layers: MemeLayer[];
}): Promise<{ ops: MemeAiOp[]; reply: string }> {
  const { data, error } = await supabase.functions.invoke<{ ops: MemeAiOp[]; reply: string }>("meme-ai", {
    body: {
      command: input.command,
      imageBase64: input.imageBase64,
      imageUrl: input.imageUrl,
      aspect: input.aspect,
      // Fotoğraf katmanının yerel adresi gönderilmez.
      layers: input.layers.map((l) => ({
        id: l.id,
        kind: l.kind,
        text: l.kind === "image" ? undefined : l.text,
        x: l.x,
        y: l.y,
        size: l.size,
        anim: l.anim,
        bubble: l.bubble,
        shape: l.shape,
      })),
    },
  });
  if (error || !data) {
    let message = t("memeFx.aiFailed");
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = aiErrorMessage(parsed.error, message);
    } catch {
      // varsayılan mesaj
    }
    throw new Error(message);
  }
  return data;
}

/**
 * Adımları editörün durumuna uygular. Kırpma, yapay zekânın gördüğü tuvale göredir: mevcut kırpmayla birleştirilir
 * (`absolute`: yapay zekâ görselin tamamını gördüyse doğrudan kullanılır).
 */
export function applyMemeAiOps(
  ops: MemeAiOp[],
  state: { layers: MemeLayer[]; region: CropRegion | null },
  newId: () => string,
  absolute = false,
): { layers: MemeLayer[]; region: CropRegion | null; selected: string | null } {
  let layers = [...state.layers];
  let region = state.region;
  let selected: string | null = null;
  const anim = (v: string | null) => (isAnim(v) ? v : undefined);
  for (const o of ops) {
    if (o.type === "crop") {
      if (o.x == null || o.y == null || o.w == null || o.h == null) continue;
      const inner = { x: o.x, y: o.y, w: o.w, h: o.h };
      region = absolute ? composeRegion(null, inner) : composeRegion(region, inner);
    } else if (o.type === "remove") {
      layers = layers.filter((l) => l.id !== o.id);
    } else if (o.type === "front" || o.type === "back") {
      const l = layers.find((x) => x.id === o.id);
      if (!l) continue;
      const rest = layers.filter((x) => x.id !== o.id);
      // Arka plan fotoğrafı katman değil; "en arka" katmanların en altı demek.
      layers = o.type === "front" ? [...rest, l] : [l, ...rest];
      selected = l.id;
    } else if (o.type === "duplicate") {
      const l = layers.find((x) => x.id === o.id);
      if (!l) continue;
      const copy: MemeLayer = {
        ...l,
        id: newId(),
        x: o.x ?? Math.min(0.92, l.x + 0.08),
        y: o.y ?? Math.min(0.92, l.y + 0.08),
      };
      layers.push(copy);
      selected = copy.id;
    } else if (o.type === "update") {
      layers = layers.map((l) => {
        if (l.id !== o.id) return l;
        const next: MemeLayer = { ...l };
        if (o.text != null && l.kind !== "image") next.text = o.text;
        if (o.x != null) next.x = o.x;
        if (o.y != null) next.y = o.y;
        if (o.size != null) next.size = o.size;
        if (o.rotation != null) next.rotation = o.rotation;
        if (o.color && COLOR_HEX[o.color] && l.kind !== "bubble") next.color = COLOR_HEX[o.color];
        if (o.boxed != null) next.boxed = o.boxed;
        if (l.kind === "bubble") {
          if (isBubble(o.bubble)) {
            next.bubble = o.bubble;
            delete next.color;
          }
          if (isBubbleShape(o.shape)) next.shape = o.shape;
          if (o.color && BUBBLE_COLORS_BY_NAME[o.color]) next.color = BUBBLE_COLORS_BY_NAME[o.color];
        }
        if (o.anim === "none") delete next.anim;
        else if (isAnim(o.anim) && l.kind !== "image") next.anim = o.anim;
        return next;
      });
      selected = o.id;
    } else {
      const base = { x: o.x ?? 0.5, y: o.y ?? 0.5, rotation: o.rotation ?? 0, anim: anim(o.anim), id: newId() };
      let layer: MemeLayer | null = null;
      if (o.type === "add_text" && o.text) {
        layer = {
          ...base,
          kind: "text",
          text: o.text,
          size: o.size ?? 0.09,
          color: (o.color && COLOR_HEX[o.color]) || undefined,
          boxed: o.boxed ?? undefined,
        };
      } else if (o.type === "add_sticker" && o.text) {
        layer = { ...base, kind: "sticker", text: o.text.slice(0, 8), size: o.size ?? 0.16 };
      } else if (o.type === "add_bubble") {
        const kind = isBubble(o.bubble) ? o.bubble : "shock";
        const preset = BUBBLES.find((b) => b.key === kind)!;
        layer = {
          ...base,
          kind: "bubble",
          bubble: kind,
          shape: isBubbleShape(o.shape) ? o.shape : preset.shape,
          color: (o.color && BUBBLE_COLORS_BY_NAME[o.color]) || undefined,
          text: o.text || t(preset.label),
          size: o.size ?? 0.075,
        };
      }
      if (layer) {
        layers.push(layer);
        selected = layer.id;
      }
    }
  }
  return { layers: layers.slice(0, 30), region, selected };
}
