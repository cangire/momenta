import { useState } from "react";

import type { MemeLayer } from "@/components/meme-canvas";
import type { Cutout } from "@/lib/cutout";
import { t } from "@/lib/i18n";

let layerSeq = 0;
export const newLayerId = () => `l${++layerSeq}`;

type NewLayer = Omit<MemeLayer, "id" | "x" | "y" | "rotation"> & Partial<MemeLayer>;

/** Tuvaldeki katmanlar: seçili olan, yerinde düzenlenen ve sürüklenen. */
export function useLayers() {
  const [layers, setLayers] = useState<MemeLayer[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  // Yerinde düzenlenen yazı / balon katmanı (tuvalde dokununca ya da yeni yazı eklenince).
  const [editing, setEditing] = useState<string | null>(null);
  // Katman sürüklenirken sayfa kaymasın (iOS'ta sayfanın kaydırması katmanın dokunmasına rağmen devreye giriyordu).
  const [dragging, setDragging] = useState(false);
  const current = layers.find((l) => l.id === selected) ?? null;

  /** Ekler, seçer ve kimliğini döner. */
  function add(l: NewLayer): string {
    const layer: MemeLayer = { x: 0.5, y: 0.5, rotation: 0, ...l, id: newLayerId() };
    setLayers((prev) => [...prev, layer]);
    setSelected(layer.id);
    return layer.id;
  }
  function patch(id: string, p: Partial<MemeLayer>) {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...p } : l)));
  }
  /** Katmanı sil (tuvaldeki "×" ya da paneldeki Sil). */
  function remove(id: string) {
    setLayers((prev) => prev.filter((l) => l.id !== id));
    setSelected((cur) => (cur === id ? null : cur));
  }
  function bringFront() {
    if (current) setLayers((prev) => [...prev.filter((l) => l.id !== current.id), current]);
  }
  function addClassic() {
    const line = (text: string, y: number): MemeLayer => ({
      id: newLayerId(),
      kind: "text",
      text,
      x: 0.5,
      y,
      size: 0.09,
      rotation: 0,
    });
    const lines = [line(t("memeNew.topText"), 0.1), line(t("memeNew.bottomText"), 0.9)];
    setLayers((prev) => [...prev, ...lines]);
    setSelected(lines[0].id);
  }
  function addCutout(c: Cutout) {
    add({
      kind: "image",
      uri: c.outlined,
      cutout: { plain: c.plain, outlined: c.outlined },
      aspect: c.aspect,
      size: 0.45,
    });
  }

  return {
    layers,
    setLayers,
    selected,
    setSelected,
    current,
    editingLayer: layers.find((l) => l.id === editing) ?? null,
    setEditing,
    dragging,
    setDragging,
    add,
    patch,
    remove,
    bringFront,
    addClassic,
    addCutout,
  };
}
export type Layers = ReturnType<typeof useLayers>;
