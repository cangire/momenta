// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (eas-config.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync, readFileSync } = require("fs") as {
  readdirSync(p: string, o: { recursive: true }): string[];
  readFileSync(p: string, enc: "utf8"): string;
};
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

export {};

/** supabase-js'te `signOut()` varsayılanı "global": bir telefonda çıkış, diğer bütün cihazları da çıkarıyordu. */
it("auth.signOut her yerde kapsamı açıkça söyler", () => {
  const root = join(__dirname, "..");
  const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__"));
  const calls = files.flatMap((f) => readFileSync(join(root, f), "utf8").match(/auth\.signOut\([^)]*\)/g) ?? []);
  expect(calls.sort()).toEqual([
    'auth.signOut({ scope: "global" })',
    'auth.signOut({ scope: "local" })',
    'auth.signOut({ scope: "others" })',
  ]);
});
