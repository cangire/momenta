import { day, night, type Palette } from "@/constants/colors";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// WCAG AA: normal yazı en az 4,5:1. İki görünümde de aynı çiftler kullanılır.
const PAIRS: [keyof Palette, keyof Palette][] = [
  ...(["text", "textSoft", "textMuted", "accent", "danger", "ok", "star"] as const).flatMap((fg) => [
    [fg, "bg"] as [keyof Palette, keyof Palette],
    [fg, "surface"] as [keyof Palette, keyof Palette],
  ]),
  ["text", "raised"],
  ["textMuted", "raised"],
  ["bg", "accent"],
  ["bg", "text"],
  ["text", "accentFill"],
  ["text", "dangerFill"],
  ["text", "okFill"],
];

describe.each([
  ["gece", night],
  ["gündüz", day],
])("%s görünümü", (_name, p) => {
  it.each(PAIRS)("%s yazısı %s üstünde okunur", (fg, bg) => {
    expect(contrast(p[fg], p[bg])).toBeGreaterThanOrEqual(4.5);
  });
});
