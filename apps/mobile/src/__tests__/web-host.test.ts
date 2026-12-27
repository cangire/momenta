// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (eas-config.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require("fs") as { readFileSync(p: string, enc: "utf8"): string };
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * mymomenta.app'teki web uygulaması `momenta-web` Worker'ının statik dosyalarından sunulur. Expo web çıktısı tek sayfa
 * (`output: "single"`) olduğu için bilinmeyen adresler index.html'e düşmeli (web-host/src/index.ts, testi yanında).
 */
const toml = readFileSync(join(__dirname, "..", "..", "..", "..", "web-host", "wrangler.toml"), "utf8");
const appJson = JSON.parse(readFileSync(join(__dirname, "..", "..", "app.json"), "utf8"));

it("web çıktısı tek sayfa ve bilinmeyen adresler Worker'a gider", () => {
  expect(appJson.expo.web.output).toBe("single");
  expect(toml).toMatch(/main = "src\/index\.ts"/);
  expect(toml).toMatch(/not_found_handling = "none"/);
  expect(toml).toMatch(/directory = "\.\.\/apps\/mobile\/dist"/);
});

it("alan adının tamamını ve www'yu kapsar (paylaşım rotaları daha belirgin olduğu için önce gelir)", () => {
  expect(toml).toContain('pattern = "mymomenta.app/*"');
  expect(toml).toContain('pattern = "www.mymomenta.app/*"');
});

it("özetli dosyalar tarayıcıda kalıcı önbelleğe alınır, index.html alınmaz", () => {
  const headers = readFileSync(join(__dirname, "..", "..", "public", "_headers"), "utf8");
  const paths = headers.split("\n").filter((l) => l.startsWith("/"));
  expect(paths).toEqual(["/*", "/_expo/static/*", "/assets/*"]);
  expect(headers.match(/max-age=31536000, immutable/g)).toHaveLength(2);
});

it("güvenlik başlıkları dosyalarda ve betikte aynı", () => {
  const headers = readFileSync(join(__dirname, "..", "..", "public", "_headers"), "utf8");
  const worker = readFileSync(join(__dirname, "..", "..", "..", "..", "web-host", "src", "index.ts"), "utf8");
  const all = headers.split("\n/*\n")[1].split("\n#")[0].trim().split("\n");
  expect(all).toHaveLength(5);
  for (const line of all) {
    const [, name, value] = /^\s*([^:]+): (.+)$/.exec(line)!;
    expect(worker).toContain(`"${name}": "${value}"`);
  }
});

it("telefona özel ağır paketler web çıktısına girmez", () => {
  const src = (f: string) => readFileSync(join(__dirname, "..", "lib", f), "utf8");
  expect(src("store-sdk.web.ts")).not.toMatch(/^(import|export) .*from "react-native-purchases"/m);
  expect(src("purchases.ts")).not.toMatch(/^import (?!type).*react-native-purchases/m);
  expect(src("livekit-globals.web.ts")).not.toContain("@livekit");
  expect(src("voice.ts")).not.toContain("@livekit");
});
