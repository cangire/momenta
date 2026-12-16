import { colors } from "@/constants/colors";

// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (eas-config.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync, readFileSync, statSync } = require("fs") as {
  readdirSync(p: string): string[];
  readFileSync(p: string, enc: "utf8"): string;
  statSync(p: string): { isDirectory(): boolean };
};
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/** WCAG göreli parlaklık ve kontrast oranı. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("renk kontrastı (WCAG AA, normal yazı 4,5:1)", () => {
  it("mor dolgu üstünde beyaz yazı (düğmeler, rozetler)", () => {
    expect(contrast(colors.text, colors.accentFill)).toBeGreaterThanOrEqual(4.5);
  });
  it("koyu zeminde ve kartta soluk yazı", () => {
    expect(contrast(colors.textMuted, colors.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.textMuted, colors.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it("koyu zeminde mor yazı ve bağlantılar", () => {
    expect(contrast(colors.accent, colors.bg)).toBeGreaterThanOrEqual(4.5);
  });
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return /\.tsx?$/.test(p) ? [p] : [];
  });
}

it("11 pikselden küçük yazı yok (okunan metin 12, sayı rozetleri ve afiş üstü etiketler en az 11)", () => {
  const small: string[] = [];
  for (const f of files(join(__dirname, ".."))) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/fontSize: (\d+(?:\.\d+)?)/g)) {
      if (Number(m[1]) < 11) small.push(`${f.slice(f.indexOf("src/"))}: ${m[0]}`);
    }
  }
  expect(small).toEqual([]);
});
