import { installWebShare, shareText, webShare } from "@/lib/web-share";
import { t } from "@/lib/i18n";

const env = (nav: Record<string, unknown>) => ({ navigator: nav, alert: jest.fn() });

it("shareText: mesaj bağlantıyı içeriyorsa tekrar eklenmez, içermiyorsa sona eklenir", () => {
  expect(shareText({ message: "Bak\nhttps://x.app/s/1", url: "https://x.app/s/1" })).toBe("Bak\nhttps://x.app/s/1");
  expect(shareText({ message: "Bak", url: "https://x.app/s/1" })).toBe("Bak\nhttps://x.app/s/1");
  expect(shareText({ url: "https://x.app/s/1" })).toBe("https://x.app/s/1");
});

it("tarayıcıda paylaşma yoksa panoya kopyalar ve söyler", async () => {
  const writeText = jest.fn(() => Promise.resolve());
  const e = env({ clipboard: { writeText } });
  await expect(webShare({ message: "Momenta 2026 özetim" }, e)).resolves.toEqual({ action: "sharedAction" });
  expect(writeText).toHaveBeenCalledWith("Momenta 2026 özetim");
  expect(e.alert).toHaveBeenCalledWith(`${t("common.copiedTitle")}\n\n${t("common.copiedBody")}`);
});

it("paylaşma varsa onu kullanır; mesajdaki bağlantı ayrıca gönderilmez", async () => {
  const share = jest.fn(() => Promise.resolve());
  const e = env({ share, clipboard: { writeText: jest.fn() } });
  await webShare({ message: "Bak\nhttps://x.app/s/1", url: "https://x.app/s/1" }, e);
  expect(share).toHaveBeenCalledWith({ title: undefined, text: "Bak\nhttps://x.app/s/1", url: undefined });
  expect(e.alert).not.toHaveBeenCalled();
});

it("kullanıcı paylaşmayı kapatırsa kopyalamaz", async () => {
  const writeText = jest.fn();
  const e = env({
    share: () => Promise.reject(Object.assign(new Error("x"), { name: "AbortError" })),
    clipboard: { writeText },
  });
  await expect(webShare({ message: "a" }, e)).resolves.toEqual({ action: "dismissedAction" });
  expect(writeText).not.toHaveBeenCalled();
});

it("paylaşma reddedilirse (ör. izin yok) panoya düşer", async () => {
  const writeText = jest.fn(() => Promise.resolve());
  const e = env({
    share: () => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })),
    clipboard: { writeText },
  });
  await webShare({ url: "https://x.app" }, e);
  expect(writeText).toHaveBeenCalledWith("https://x.app");
});

it("installWebShare Share.share'i değiştirir", () => {
  const target = { share: () => {} };
  installWebShare(target);
  expect(target.share).not.toBe(undefined);
  expect(typeof target.share).toBe("function");
});
