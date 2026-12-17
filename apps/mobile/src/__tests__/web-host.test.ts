// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (eas-config.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require("fs") as { readFileSync(p: string, enc: "utf8"): string };
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * mymomenta.app'teki web uygulaması `momenta-web` Worker'ının statik dosyalarından sunulur. Expo web çıktısı tek sayfa
 * (`output: "single"`) olduğu için bilinmeyen adresler index.html'e düşmeli; yoksa /library gibi adresler 404 verir.
 */
const toml = readFileSync(join(__dirname, "..", "..", "..", "..", "web-host", "wrangler.toml"), "utf8");
const appJson = JSON.parse(readFileSync(join(__dirname, "..", "..", "app.json"), "utf8"));

it("web çıktısı tek sayfa ve Worker bilinmeyen adresleri index.html'e düşürür", () => {
  expect(appJson.expo.web.output).toBe("single");
  expect(toml).toMatch(/not_found_handling = "single-page-application"/);
  expect(toml).toMatch(/directory = "\.\.\/apps\/mobile\/dist"/);
});

it("alan adının tamamını ve www'yu kapsar (paylaşım rotaları daha belirgin olduğu için önce gelir)", () => {
  expect(toml).toContain('pattern = "mymomenta.app/*"');
  expect(toml).toContain('pattern = "www.mymomenta.app/*"');
});
