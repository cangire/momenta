import { guideDemo } from "@/lib/guide-demos";
import * as i18n from "@/lib/i18n";

const WITH_DEMO = [
  ..."library discover assistant calendar recommend groups social lists voice invite".split(" "),
  ..."people listen types reading reels memes community steam video".split(" "),
];
afterEach(() => jest.restoreAllMocks());

it.each(["tr", "en"] as const)("canlandırmalar eksiksiz (%s)", (lang) => {
  jest.spyOn(i18n, "getLocale").mockReturnValue(lang);
  for (const topic of WITH_DEMO) {
    const steps = guideDemo(topic)!;
    expect(steps.length).toBeGreaterThanOrEqual(2);
    // Kısa altyazı: iki satırı geçmesin; aynı altyazı iki adımda olmasın.
    for (const s of steps) {
      expect(s.caption.length).toBeLessThanOrEqual(60);
      expect(s.items.length).toBeGreaterThan(0);
      for (const i of s.items) if (i.kind === "chips" && i.tap !== undefined) expect(i.labels[i.tap]).toBeTruthy();
    }
    expect(new Set(steps.map((s) => s.caption)).size).toBe(steps.length);
  }
});

it("dosya indirme anlatımlarında canlandırma yok", () => {
  expect(guideDemo("spotify")).toBeNull();
});
