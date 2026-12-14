// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı.
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync } = require("fs") as {
  readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
};
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

// Expo Router, src/app altındaki her .ts/.tsx dosyasını sayfa sayar ve uygulamaya paketler.
// Ekran testleri src/__tests__/screens altında durmalı.
it("src/app altında test dosyası yok", () => {
  const root = join(__dirname, "..", "app");
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(test|spec)\.[tj]sx?$/.test(e.name) || dir.includes("__tests__")) found.push(p.slice(root.length));
    }
  };
  walk(root);
  expect(found).toEqual([]);
});
