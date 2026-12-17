// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (eas-config.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require("fs") as { readFileSync(p: string, enc: "utf8"): string };
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * Yan yana dizilen afiş kartlarında başlık 1 ya da 2 satır olabilir. Başlık her zaman iki satırlık yer kaplamazsa
 * altındaki bilgi (yıl, puan, fiyat, tarih…) kısa adlı kartta yukarı kayar ve sıra bozuk görünür. Bu yüzden bu
 * başlıklarda minHeight = 2 × lineHeight.
 */
const CASES: [file: string, style: string][] = [
  ["components/library-poster.tsx", "title"],
  ["app/(app)/upcoming.tsx", "title"],
  ["app/(app)/(tabs)/index.tsx", "cardTitle"],
  ["app/(app)/stats.tsx", "topTitle"],
  ["components/for-you-picks.tsx", "name"],
  ["components/deals-shelf.tsx", "name"],
  ["components/featured-strip.tsx", "name"],
  ["components/youtube-section.tsx", "cardTitle"],
];

it.each(CASES)("%s → %s iki satırlık yer kaplar", (file, style) => {
  const src = readFileSync(join(__dirname, "..", file), "utf8");
  const block = src.match(new RegExp(`\\n\\s+${style}: \\{([^}]*)\\}`))?.[1];
  expect(block).toBeDefined();
  const lineHeight = Number(block!.match(/lineHeight: (\d+)/)?.[1]);
  const minHeight = Number(block!.match(/minHeight: (\d+)/)?.[1]);
  expect(lineHeight).toBeGreaterThan(0);
  expect(minHeight).toBe(2 * lineHeight);
});
