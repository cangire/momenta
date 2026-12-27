import { useState, type RefObject } from "react";

import type { MemeLayer } from "@/components/meme-canvas";
import { t } from "@/lib/i18n";
import { applyMemeAiOps, askMemeAi } from "@/lib/meme-ai";
import type { CropRegion } from "@/lib/meme-fx";
import { captureViewBase64, snapshotAvailable, type ViewHandle } from "@/lib/snapshot";

import type { Picked } from "./constants";
import { newLayerId, type Layers } from "./use-layers";
import type { Look } from "./use-look";

const CAPTURE_WIDTH = 768;
const MAX_HISTORY = 10;

/** Yapay zekâ komutu, son cevabı ve geri alma geçmişi. */
export function useMemeAi({
  picked,
  canvas,
  look,
  canvasRef,
  onError,
}: {
  picked: Picked | null;
  canvas: Layers;
  look: Look;
  canvasRef: RefObject<ViewHandle | null>;
  onError: (message: string | null) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [history, setHistory] = useState<{ layers: MemeLayer[]; region: CropRegion | null }[]>([]);
  const { layers, setLayers, setSelected } = canvas;
  const { region, setRegion } = look;

  /** Yapay zekâ tuvali (kırpılmış hâli ve katmanlarıyla) görür; olmazsa (web / eski sürüm) görselin adresini. */
  async function sight(p: Picked): Promise<{ imageBase64?: string; imageUrl?: string }> {
    if (snapshotAvailable && canvasRef.current) {
      await new Promise((r) => setTimeout(r, 80));
      return { imageBase64: await captureViewBase64(canvasRef.current, CAPTURE_WIDTH, CAPTURE_WIDTH / look.aspect) };
    }
    if (/^https:\/\//.test(p.url)) return { imageUrl: p.url };
    throw new Error(t("memeFx.aiNeedSnapshot"));
  }

  async function run() {
    const command = text.trim();
    if (!picked || command.length < 2 || busy) return;
    setBusy(true);
    setReply(null);
    onError(null);
    setSelected(null);
    try {
      const { imageBase64, imageUrl } = await sight(picked);
      const res = await askMemeAi({ command, imageBase64, imageUrl, aspect: look.aspect, layers });
      setHistory((h) => [...h.slice(1 - MAX_HISTORY), { layers, region }]);
      const next = applyMemeAiOps(res.ops, { layers, region: picked.blank ? null : region }, newLayerId, !imageBase64);
      setLayers(next.layers);
      if (!picked.blank) setRegion(next.region);
      if (next.region) look.setCrop(null);
      setSelected(next.selected);
      setReply(res.reply);
      setText("");
    } catch (e) {
      onError(e instanceof Error && e.message ? e.message : t("memeFx.aiFailed"));
    } finally {
      setBusy(false);
    }
  }

  function undo() {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setLayers(last.layers);
    setRegion(last.region);
    setSelected(null);
    setReply(null);
  }

  return { text, setText, busy, reply, history, run, undo };
}
