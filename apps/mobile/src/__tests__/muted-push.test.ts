// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (web-host.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync, readFileSync } = require("fs") as {
  readdirSync(p: string): string[];
  readFileSync(p: string, enc: "utf8"): string;
};
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

it("ayarlarda kapatılabilen her bildirim türünü sunucu da tanır (tanımazsa kapatma kaydedilmez)", () => {
  const screen = readFileSync(join(__dirname, "../app/(app)/notification-settings.tsx"), "utf8");
  const kinds = [...screen.matchAll(/kinds: \[("[^\]]*)\]/g)].flatMap((m) => m[1].match(/\w+/g) ?? []);
  expect(kinds.length).toBeGreaterThan(10);

  const dir = join(__dirname, "../../../../supabase/migrations");
  const bodies = readdirSync(dir)
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8").match(/function set_muted_push[\s\S]*?where k in \(([^)]*)\)/)?.[1])
    .filter(Boolean);
  const known: string[] = bodies[bodies.length - 1]!.match(/\w+/g) ?? [];
  expect(kinds.filter((k) => !known.includes(k))).toEqual([]);
});
