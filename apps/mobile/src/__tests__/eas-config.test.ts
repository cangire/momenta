import { readFileSync } from "fs";
import { join } from "path";

const root = join(__dirname, "../..");
const eas = JSON.parse(readFileSync(join(root, "eas.json"), "utf8"));

describe("eas.json: Android kapalı test gönderimi", () => {
  const android = eas.submit.production.android;

  it("kapalı test kanalına (alpha) gönderir", () => {
    expect(android.track).toBe("alpha");
    expect(android.releaseStatus).toBe("completed");
  });

  it("servis hesabı anahtarı depoya girmez", () => {
    const ignored = readFileSync(join(root, ".gitignore"), "utf8").split("\n").map((l) => l.trim());
    expect(ignored).toContain(android.serviceAccountKeyPath.replace(/^\.\//, ""));
  });

  it("üretim derlemesi Play için AAB (apk değil) ve production kanalında", () => {
    expect(eas.build.production.android?.buildType ?? "app-bundle").toBe("app-bundle");
    expect(eas.build.production.channel).toBe("production");
  });
});
