import { day, night } from "@/constants/colors";

// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (accessibility.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync, readFileSync, statSync } = require("fs") as {
  readdirSync(p: string): string[];
  readFileSync(p: string, enc: "utf8"): string;
  statSync(p: string): { isDirectory(): boolean };
};
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return /\.tsx?$/.test(p) ? [p] : [];
  });
}

const root = join(__dirname, "..");
const read = (dirs: string[]) =>
  dirs.flatMap((d) => files(join(root, d))).map((f) => [f.slice(root.length + 1), readFileSync(f, "utf8")] as const);
const ui = read(["app", "components"]);

it("düğmeler ortak Pressable'ı kullanır (basınca tepki verir)", () => {
  const bad = ui.filter(
    ([f, src]) =>
      f !== "components/pressable.tsx" &&
      [...src.matchAll(/import \{([^}]*)\} from "react-native";/g)].some((m) => /\bPressable\b/.test(m[1])),
  );
  expect(bad.map(([f]) => f)).toEqual([]);
});

it("görünüme özgü renkler elle yazılmaz (palet değişince eskisi kalmasın)", () => {
  // Kapak üstü rozetlerde de kullanılan genel sarı ve yeşil dışında.
  const generic = ["#FBBF24", "#34D399"];
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
  const own = [...Object.values(night), ...Object.values(day)].filter((c) => c[0] === "#" && !generic.includes(c));
  const bad = ui.flatMap(([f, src]) => {
    const flat = src.replace(/\s+/g, "").toUpperCase();
    return own
      .filter((c) => flat.includes(`"${c.toUpperCase()}"`) || flat.includes(`RGBA(${rgb(c)},`))
      .map((c) => `${f}: ${c}`);
  });
  expect(bad).toEqual([]);
});

it("saydam başlığın altındaki üst boşluk sabit sayı değil (yeni telefonlarda içerik başlığın altında kalıyordu)", () => {
  expect(ui.filter(([, src]) => /paddingTop: (9\d|1[01]\d)\b/.test(src)).map(([f]) => f)).toEqual([]);
});

it("kutularda kalın renkli yan şerit yok", () => {
  expect(ui.filter(([, src]) => /border(Left|Right)Width: ([3-9]|\d\d)/.test(src)).map(([f]) => f)).toEqual([]);
});

it("metinlerde uzun tire ayraç olarak kullanılmaz", () => {
  // Satır başındaki tire alıntının sahibini gösterir ("— karakter, yapım"), o kalır.
  const bad = read(["locales"]).flatMap(([f, src]) =>
    src
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && / — /.test(l.replace(/\/\/.*$/, "")))
      .map((l) => `${f}: ${l.trim()}`),
  );
  expect(bad).toEqual([]);
});

it("yazı yazılan sayfalarda aşağı kaydırınca klavye kapanır", () => {
  const count = (src: string, re: RegExp) => (src.match(re) ?? []).length;
  const bad = ui.filter(
    ([, src]) => count(src, /keyboardShouldPersistTaps="handled"/g) > count(src, /keyboardDismissMode="on-drag"/g),
  );
  expect(bad.map(([f]) => f)).toEqual([]);
});
