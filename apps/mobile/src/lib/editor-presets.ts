import { Platform } from "react-native";

import type { MemeLayer } from "@/components/meme-canvas";
import type { TKey } from "@/lib/i18n";

/**
 * Gelişmiş editör (Üretici): yazı tipleri, filtreler, çerçeveler, kırpma oranları, rozetler ve şablonlar.
 * Hepsi tuvalde çizilir ve paylaşırken görüntüye basılır; yeni yerel paket gerekmez.
 */

export type FontKey = "default" | "serif" | "mono" | "condensed" | "marker" | "script";
export const FONT_KEYS: FontKey[] = ["default", "condensed", "serif", "mono", "marker", "script"];

/** Cihazda hazır gelen yazı tipleri (indirme yok). */
export function fontFamily(key: FontKey | undefined): string | undefined {
  if (!key || key === "default") return undefined;
  const map: Record<Exclude<FontKey, "default">, { ios: string; android: string; web: string }> = {
    serif: { ios: "Georgia-Bold", android: "serif", web: "Georgia, serif" },
    mono: { ios: "CourierNewPS-BoldMT", android: "monospace", web: "'Courier New', monospace" },
    condensed: { ios: "AvenirNextCondensed-Heavy", android: "sans-serif-condensed", web: "Impact, sans-serif" },
    marker: { ios: "MarkerFelt-Wide", android: "casual", web: "'Comic Sans MS', cursive" },
    script: { ios: "SnellRoundhand-Bold", android: "cursive", web: "'Brush Script MT', cursive" },
  };
  const f = map[key];
  return Platform.OS === "ios" ? f.ios : Platform.OS === "android" ? f.android : f.web;
}

/** Renk katmanı filtreleri (görselin üstüne yarı saydam renk). */
export type FilterKey = "none" | "warm" | "cool" | "dark" | "faded" | "vintage" | "noir";
export const FILTERS: { key: FilterKey; overlay: string | null }[] = [
  { key: "none", overlay: null },
  { key: "warm", overlay: "rgba(255,140,0,0.18)" },
  { key: "cool", overlay: "rgba(0,120,255,0.18)" },
  { key: "dark", overlay: "rgba(0,0,0,0.38)" },
  { key: "faded", overlay: "rgba(255,255,255,0.24)" },
  { key: "vintage", overlay: "rgba(112,66,20,0.28)" },
  { key: "noir", overlay: "rgba(20,20,30,0.55)" },
];
export const filterOverlay = (key: FilterKey | undefined) => FILTERS.find((f) => f.key === key)?.overlay ?? null;

/** Çerçeve rengi (null: yok). */
export const FRAMES: (string | null)[] = [null, "#ffffff", "#000000", "#8b5cf6", "#facc15"];

/** Kırpma: null = görselin kendi oranı. 9:16 hikâyeye hazır. */
export const CROPS: { key: string; ratio: number | null; label: string }[] = [
  { key: "orig", ratio: null, label: "—" },
  { key: "1:1", ratio: 1, label: "1:1" },
  { key: "4:5", ratio: 4 / 5, label: "4:5" },
  { key: "9:16", ratio: 9 / 16, label: "9:16" },
  { key: "16:9", ratio: 16 / 9, label: "16:9" },
];

/** Rozet çıkartmaları: kutulu yazı katmanı olarak eklenir. */
export const BADGES: { label: TKey; color: string }[] = [
  { label: "editor.badge.spoiler", color: "#ef4444" },
  { label: "editor.badge.watched", color: "#8b5cf6" },
  { label: "editor.badge.read", color: "#3b82f6" },
  { label: "editor.badge.played", color: "#22c55e" },
  { label: "editor.badge.masterpiece", color: "#facc15" },
  { label: "editor.badge.favorite", color: "#ec4899" },
  { label: "editor.badge.letdown", color: "#000000" },
  { label: "editor.badge.tenOfTen", color: "#facc15" },
];

/** Şablon: düz arka planla (görselsiz) ya da seçili görselin üstüne hazır katmanlar. */
export interface EditorTemplate {
  key: string;
  label: TKey;
  icon: string;
  /** Görselsiz şablonun arka planı ve oranı. */
  background?: string;
  aspect?: number;
  layers: (t: (k: TKey) => string) => Omit<MemeLayer, "id">[];
}

const text = (
  value: string,
  x: number,
  y: number,
  size: number,
  extra: Partial<MemeLayer> = {},
): Omit<MemeLayer, "id"> => ({ kind: "text", text: value, x, y, size, rotation: 0, ...extra });

export const TEMPLATES: EditorTemplate[] = [
  {
    key: "classic",
    label: "editor.template.classic",
    icon: "reorder-two-outline",
    layers: (t) => [text(t("memeNew.topText"), 0.5, 0.1, 0.09), text(t("memeNew.bottomText"), 0.5, 0.9, 0.09)],
  },
  {
    key: "rating",
    label: "editor.template.rating",
    icon: "star-outline",
    layers: (t) => [
      text(t("editor.badge.watched"), 0.2, 0.08, 0.05, { boxed: true, color: "#8b5cf6" }),
      text(t("editor.template.ratingTitle"), 0.5, 0.82, 0.07, { boxed: true, color: "#000000" }),
      text("★ 9/10", 0.5, 0.93, 0.06, { boxed: true, color: "#facc15" }),
    ],
  },
  {
    key: "top5",
    label: "editor.template.top5",
    icon: "list-outline",
    background: "#1e1b4b",
    aspect: 4 / 5,
    layers: (t) => [
      text(t("editor.template.top5Title"), 0.5, 0.1, 0.08, { font: "condensed", color: "#facc15" }),
      ...[1, 2, 3, 4, 5].map((n) =>
        text(`${n}. ${t("editor.template.item")}`, 0.5, 0.18 + n * 0.14, 0.06, {
          boxed: true,
          color: n === 1 ? "#facc15" : "#ffffff",
        }),
      ),
    ],
  },
  {
    key: "quote",
    label: "editor.template.quote",
    icon: "chatbox-ellipses-outline",
    background: "#111827",
    aspect: 1,
    layers: (t) => [
      text("“", 0.15, 0.18, 0.25, { font: "serif", color: "#8b5cf6", outline: false }),
      text(t("editor.template.quoteText"), 0.5, 0.5, 0.065, { font: "serif", outline: false }),
      text(t("editor.template.quoteBy"), 0.5, 0.82, 0.045, { color: "#a1a1aa", outline: false }),
    ],
  },
  {
    key: "versus",
    label: "editor.template.versus",
    icon: "git-compare-outline",
    background: "#0f172a",
    aspect: 1,
    layers: (t) => [
      text(t("editor.template.left"), 0.27, 0.45, 0.07, { boxed: true, color: "#3b82f6" }),
      text("VS", 0.5, 0.45, 0.12, { font: "condensed", color: "#facc15" }),
      text(t("editor.template.right"), 0.73, 0.45, 0.07, { boxed: true, color: "#ef4444" }),
      text(t("editor.template.versusQuestion"), 0.5, 0.82, 0.055, { outline: false }),
    ],
  },
];
