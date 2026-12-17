// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (router-dir.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require("fs") as { readFileSync(p: string, enc: "utf8"): string };
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

const root = join(__dirname, "../..");
const eas = JSON.parse(readFileSync(join(root, "eas.json"), "utf8"));

describe("eas.json: Android kapalı test gönderimi", () => {
  const android = eas.submit.production.android;

  it("kapalı test kanalına (alpha) gönderir", () => {
    expect(android.track).toBe("alpha");
    expect(android.releaseStatus).toBe("completed");
  });

  it("servis hesabı anahtarı depoya girmez (kök .gitignore'da)", () => {
    const lines = (p: string) =>
      readFileSync(p, "utf8")
        .split("\n")
        .map((l: string) => l.trim());
    const key = android.serviceAccountKeyPath.replace(/^\.\//, "");
    expect(lines(join(root, "../../.gitignore"))).toContain(`apps/mobile/${key}`);
  });

  it("apps/mobile/.gitignore değişmez (fingerprint'e girer; değişirse OTA mevcut derlemelere ulaşmaz)", () => {
    const ignored = readFileSync(join(root, ".gitignore"), "utf8");
    expect(ignored).not.toContain("play-service-account");
  });

  it("üretim derlemesi Play için AAB (apk değil) ve production kanalında", () => {
    expect(eas.build.production.android?.buildType ?? "app-bundle").toBe("app-bundle");
    expect(eas.build.production.channel).toBe("production");
  });
});

describe("Android App Links (public/.well-known/assetlinks.json)", () => {
  const links = JSON.parse(readFileSync(join(root, "public/.well-known/assetlinks.json"), "utf8"));
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")).expo.android;

  it("uygulama paketine ve App Links alanına ait", () => {
    expect(links[0].relation).toEqual(["delegate_permission/common.handle_all_urls"]);
    expect(links[0].target.package_name).toBe(app.package);
    const hosts = app.intentFilters.flatMap((f: { data: { host?: string }[] }) => f.data.map((d) => d.host));
    expect(hosts).toContain("cangires-team-momenta.expo.app");
    // Paylaşım bağlantıları mymomenta.app'te (share-worker); dosyaları Worker expo.app'ten sunar.
    expect(hosts).toEqual(expect.arrayContaining(["mymomenta.app", "www.mymomenta.app"]));
  });

  it("Android'de fiziksel aktivite izni yok (Play sağlık beyanı istemesin; yalnızca ivme sensörü kullanılıyor)", () => {
    expect(app.blockedPermissions).toContain("android.permission.ACTIVITY_RECOGNITION");
    expect(app.permissions ?? []).not.toContain("android.permission.ACTIVITY_RECOGNITION");
  });

  it("iOS Universal Links mymomenta.app'i de kapsar", () => {
    const ios = JSON.parse(readFileSync(join(root, "app.json"), "utf8")).expo.ios;
    expect(ios.associatedDomains).toEqual(
      expect.arrayContaining(["applinks:mymomenta.app", "applinks:www.mymomenta.app"]),
    );
  });

  it("parmak izleri SHA-256 biçiminde (32 bayt, iki noktayla)", () => {
    const prints: string[] = links[0].target.sha256_cert_fingerprints;
    expect(prints.length).toBeGreaterThan(0);
    for (const p of prints) expect(p).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});
