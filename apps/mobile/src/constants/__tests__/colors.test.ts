import { colors } from "@/constants/colors";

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

// WCAG AA: normal yazı en az 4,5:1.
it.each([
  ["text", "bg"],
  ["text", "surface"],
  ["textSoft", "surface"],
  ["textMuted", "bg"],
  ["textMuted", "surface"],
  ["accent", "bg"],
  ["accent", "surface"],
  ["bg", "accent"],
  ["danger", "bg"],
  ["text", "accentFill"],
  ["text", "dangerFill"],
] as const)("%s yazısı %s üstünde okunur", (fg, bg) => {
  expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
});
