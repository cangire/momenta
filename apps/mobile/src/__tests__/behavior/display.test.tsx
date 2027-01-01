/* eslint-disable @typescript-eslint/no-require-imports */
import { StyleSheet } from "react-native";
import { setLangPref, t } from "@/lib/i18n";
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/assets/images/logo-mark.png", () => "night.png");
jest.mock("@/assets/images/logo-mark-day.png", () => "day.png");
afterEach(async () => {
  await setLangPref("tr");
});
it("components/group-chat/styles · kendi mesajım ve gelen mesaj karşı uçlarda ayırt edilir", async () => {
  const M = require("@/components/group-chat/styles");
  const s = M.styles;
  const mine = StyleSheet.flatten([s.bubble, s.bubbleMine]);
  const other = StyleSheet.flatten([s.bubble, s.bubbleOther]);
  expect(mine.borderBottomRightRadius).toBeLessThan(mine.borderRadius);
  expect(other.borderBottomLeftRadius).toBeLessThan(other.borderRadius);
  expect(mine.backgroundColor).not.toBe(other.backgroundColor);
  expect(StyleSheet.flatten([s.bubbleRow, s.bubbleRowMine]).justifyContent).toBe("flex-end");
});
it("components/meme-editor/styles · sahne seçilince çerçeve gelir ve küçük resim boyutu korunur", async () => {
  const M = require("@/components/meme-editor/styles");
  const s = M.styles;
  const selected = StyleSheet.flatten([s.thumb, s.thumbOn]);
  expect(selected.borderWidth).toBeGreaterThan(0);
  expect(selected.width).toBe(s.thumb.width);
  expect(selected.height).toBe(s.thumb.height);
  expect(selected.width).toBeGreaterThan(selected.height);
});
it("components/reels/styles · spoiler gizleme görüntüyü kapatır", async () => {
  const M = require("@/components/reels/styles");
  const s = M.styles;
  const hidden = StyleSheet.flatten([s.video, s.hidden]);
  expect(hidden.opacity).toBe(0);
  expect(s.video.opacity).not.toBe(0);
  expect(s.spoilerCover.overflow).toBe("hidden");
});
it("components/search/styles · arama önerileri sonuçları itmez ve seçim çubuğu kenarlara uzanır", async () => {
  const M = require("@/components/search/styles");
  const s = M.styles;
  expect(s.suggestAnchor.height).toBe(0);
  expect(s.suggestAnchor.zIndex).toBeGreaterThan(0);
  expect(s.pickBar.marginHorizontal + s.container.paddingHorizontal).toBe(0);
});
it("constants/fonts · başlık fontu ek kalınlık uygulanmadan kullanılır", async () => {
  const M = require("@/constants/fonts");
  const { heading } = require("@/components/search/styles").styles;
  expect(heading.fontFamily).toBe(M.fonts.display);
  expect(heading.fontWeight).toBeUndefined();
  expect(heading.fontFamily).toBe("BricolageGrotesque-ExtraBold");
});
it("constants/logo · gece ve gündüz farklı logo seçer", async () => {
  const M = require("@/constants/logo");
  expect(M.LOGO_MARK).toBeTruthy();
  for (const mode of ["day", "night"]) {
    jest.isolateModules(() => {
      jest.doMock("@/lib/theme", () => ({ themeMode: mode }));
      expect(require("@/constants/logo").LOGO_MARK).toBe(mode + ".png");
    });
  }
  jest.dontMock("@/lib/theme");
});
it("locales/en/account · legal.updated dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/en/account");
  await setLangPref("en");
  expect(M.default.legal.updated).toBeTruthy();
  expect(t("legal.updated", { date: "2027" })).toBe("Last updated: 2027");
});
it("locales/en/common · common.a11y.coverOption dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/en/common");
  await setLangPref("en");
  expect(M.default.a11y.coverOption).toBeTruthy();
  expect(t("common.a11y.coverOption", { n: 2 })).toBe("Cover 2");
});
it("locales/en/creative · creator.thisWeek dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/en/creative");
  await setLangPref("en");
  expect(M.default.creator.thisWeek).toBeTruthy();
  expect(t("creator.thisWeek", { n: 4 })).toBe("+4 this week");
});
it("locales/en/media · mediaDetail.citations dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/en/media");
  await setLangPref("en");
  expect(M.default.mediaDetail.citations).toBeTruthy();
  expect(t("mediaDetail.citations", { count: 2 })).toBe("2 citations");
  expect(t("mediaDetail.citations", { count: 1 })).toBe("1 citation");
});
it("locales/en/social · timeAgo.minutes dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/en/social");
  await setLangPref("en");
  expect(M.default.timeAgo.minutes).toBeTruthy();
  expect(t("timeAgo.minutes", { n: 5 })).toBe("5m ago");
});
it("locales/tr/account · legal.updated dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/tr/account");
  await setLangPref("tr");
  expect(M.default.legal.updated).toBeTruthy();
  expect(t("legal.updated", { date: "2027" })).toBe("Son güncelleme: 2027");
});
it("locales/tr/common · common.a11y.coverOption dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/tr/common");
  await setLangPref("tr");
  expect(M.default.a11y.coverOption).toBeTruthy();
  expect(t("common.a11y.coverOption", { n: 2 })).toBe("Kapak 2");
});
it("locales/tr/creative · creator.thisWeek dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/tr/creative");
  await setLangPref("tr");
  expect(M.default.creator.thisWeek).toBeTruthy();
  expect(t("creator.thisWeek", { n: 4 })).toBe("+4 bu hafta");
});
it("locales/tr/media · mediaDetail.citations dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/tr/media");
  await setLangPref("tr");
  expect(M.default.mediaDetail.citations).toBeTruthy();
  expect(t("mediaDetail.citations", { count: 2 })).toBe("2 atıf");
  expect(t("mediaDetail.citations", { count: 1 })).toBe("1 atıf");
});
it("locales/tr/social · timeAgo.minutes dil değişince parametreyi yerleştirir", async () => {
  const M = require("@/locales/tr/social");
  await setLangPref("tr");
  expect(M.default.timeAgo.minutes).toBeTruthy();
  expect(t("timeAgo.minutes", { n: 5 })).toBe("5 dk önce");
});
