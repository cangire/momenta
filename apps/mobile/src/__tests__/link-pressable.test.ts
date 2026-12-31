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

/**
 * `<Link asChild>` içindeki `Pressable`'a işlev biçiminde (`({ pressed }) => [...]`) verilen stil uygulanmaz; düzen
 * kaybolur (ör. Ara ekranındaki "Filtreyle keşfet" kartı alt alta dizilmişti). Düzen içteki View'a konmalı, Pressable
 * yalnızca basılma opaklığını taşımalı.
 */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

it("Link asChild altındaki Pressable işlev stilinde düzen stili taşımaz", () => {
  const bad: string[] = [];
  for (const f of files(join(__dirname, ".."))) {
    const src = readFileSync(f, "utf8");
    const re = /<Link\b[^>]*\basChild\b[^>]*>\s*<Pressable[^>]*style=\{\(\{ pressed \}\) => \[/g;
    if (re.test(src)) bad.push(f.slice(f.indexOf("src/")));
  }
  expect(bad).toEqual([]);
});

it("yatay listeler durum çubuğu dokunuşunu kapmaz (iPhone'da sayfa başa dönsün)", () => {
  const bad = files(join(__dirname, "..")).flatMap((f) => {
    const src = readFileSync(f, "utf8");
    return [...src.matchAll(/<(?:ScrollView|FlatList)\b[^>]*?\shorizontal\s(?!\s*scrollsToTop=\{false\})/g)].map(() =>
      f.slice(f.indexOf("src/")),
    );
  });
  expect(bad).toEqual([]);
});
