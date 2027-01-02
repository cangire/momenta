// Yalnızca geçici veritabanındaki örnek hesaplarla çalışır. Her sayfa ayrı sekmede.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { MEDIA, open, signIn, start, tab, visitor } from "./lib.mjs";

let env, member, guest;
before(async () => {
  env = await start();
  member = (await signIn(env, "deniz")).page.context();
  guest = (await visitor(env)).page.context();
});
after(() => env?.stop());
const text = (p, s) => p.getByText(s, { exact: typeof s === "string" }).first();
const see = (p, s) => text(p, s).waitFor();
const go = (p, path) => p.waitForURL((u) => u.pathname === path);
const enter = async (field, value) => {
  const initial = await field.inputValue();
  await field.fill(value);
  await field.blur();
  assert.equal(await field.inputValue(), value);
  await field.fill(initial);
  assert.equal(await field.inputValue(), initial);
};
const comment = (p) => enter(p.getByPlaceholder("Yorum yaz…"), "İlk izlenimim 🎬");
function check(key, path, name, run) {
  test("app/" + (key.startsWith("s/") ? "" : "(app)/") + key + ".tsx · " + name, async () => {
    const { page, errors } = await tab(key.startsWith("s/") ? guest : member);
    page.setDefaultTimeout(6000);
    try {
      await open(page, path);
      assert.equal(new URL(page.url()).pathname, new URL(path, env.base).pathname);
      await run(page);
      assert.deepEqual(errors, []);
    } catch (e) {
      console.error(key, (await page.locator("body").innerText()).slice(0, 320));
      throw e;
    } finally {
      await page.close();
    }
  });
}
check("(tabs)/index", "/", "zevk seçimine geçer", async (p) => {
  await text(p, "Zevkini tanıyalım").click();
  await go(p, "/taste");
});
check("_layout", "/profile-edit", "ekranın başlığını ve oturumu yükler", async (p) => {
  await see(p, "Profili düzenle");
  await see(p, /Kullanıcı adın: @deniz/);
});
check(
  "activity",
  "/activity?user=00000000-0000-4000-8000-0000000000a1&media=" + MEDIA.kitap,
  "kitap hareketinde yorum taslağı",
  async (p) => {
    await see(p, "Kızıl Dosya");
    await comment(p);
  },
);
check("appeals", "/appeals", "kaldırma yoksa itiraz formu açılmaz", async (p) => {
  await see(p, "Kaldırılan ya da değiştirilen bir paylaşımın yok.");
  assert.equal(await p.locator("textarea").count(), 0);
});
check("assistant", "/assistant", "soruyu göndermeden düzeltir", (p) =>
  enter(p.getByPlaceholder(/Bu akşam ailecek/), "Kısa film öner"),
);
check("bulk-add", "/bulk-add", "kısa sorguyu temizleyince öneriler geri gelir", async (p) => {
  await enter(p.getByPlaceholder("Eklemek istediğini ara…"), "ç");
  await see(p, "Bunlar ilgini çekebilir");
});
check("community", "/community", "başlık filtresini uygulayıp kaldırır", async (p) => {
  const field = p.getByPlaceholder(/Ara: eser/);
  await see(p, "Kıyı Yazıları");
  await field.fill("bulunmayan987");
  await text(p, "Kıyı Yazıları").waitFor({ state: "hidden" });
  await field.clear();
  await see(p, "Kıyı Yazıları");
});
check("content-types", "/content-types", "türü kapatıp yeniden açar", async (p) => {
  const field = p.locator("input[type=checkbox]").last();
  const old = await field.isChecked();
  await field.click();
  assert.equal(await field.isChecked(), !old);
  await field.click();
  assert.equal(await field.isChecked(), old);
});
check("creation-new", "/creation-new", "yeni eser başlığı taslağı", (p) =>
  enter(p.getByPlaceholder("Eserinin adı"), "Yeni Eser"),
);
check("creation/[id]", "/creation/30000000-0000-4000-8000-000000000001", "esere yorum hazırlama", async (p) => {
  await see(p, "Kıyı Yazıları");
  await comment(p);
});
check("creator", "/creator", "üretici ilk eserini başlatır", async (p) => {
  await text(p, "Eser paylaş").click();
  await go(p, "/creation-new");
});
check("data-sources", "/data-sources", "TMDB doğru dış adrese yönlendirir", async (p) => {
  await p.addInitScript(() => {
    window.open = (url) => {
      document.body.dataset.destination = String(url);
      return null;
    };
  });
  await p.reload();
  await text(p, "TMDB").click();
  await p.waitForFunction(() => document.body.dataset.destination?.startsWith("https://www.themoviedb.org"), null, {
    timeout: 5000,
  });
});
check("follow-requests", "/follow-requests", "boş istek listesinde kabul işlemi sunmaz", async (p) => {
  await see(p, "Bekleyen takip isteği yok.");
  assert.equal(await text(p, "Kabul et").count(), 0);
});
check(
  "list-edit",
  "/list-edit?id=80000000-0000-4000-8000-000000000001",
  "ad değişikliğini kaydetmeden geri alır",
  async (p) => {
    const f = p.getByPlaceholder(/Yaz playlist/);
    assert.equal(await f.inputValue(), "Yaz listem");
    await enter(f, "Kış listem");
  },
);
check("meme-list", "/meme-list?mediaId=" + MEDIA.film + "&title=Gece", "yeni sırasından editöre gider", async (p) => {
  await text(p, "Yeni").click();
  await text(p, "Anlık yap").click();
  await go(p, "/meme-new");
});
check("meme-new", "/meme-new", "editör yardımını açar", async (p) => {
  await text(p, "Nasıl yapılır?").click();
  await go(p, "/guide");
});
check("meme/[id]", "/meme/40000000-0000-4000-8000-000000000001", "anlığa yorum hazırlama", comment);
check("music-import", "/music-import", "Spotify yerine Takeout adımlarını gösterir", async (p) => {
  await text(p, "YouTube Music").click();
  await see(p, /Google Takeout/);
  assert.equal(await text(p, "Spotify gizlilik sayfası").count(), 0);
});
check("muted", "/muted", "boş engel listesinde kaldırma eylemi sunulmaz", async (p) => {
  await see(p, /Kimseyi sessize almadın/);
  assert.equal(await text(p, "Sesi aç").count(), 0);
});
check("blocked", "/blocked", "kimse engelli değilken kaldırma düğmesi sunulmaz", async (p) => {
  await see(p, /Kimseyi engellemedin/);
  assert.equal(await p.getByRole("button", { name: "Engeli kaldır" }).count(), 0);
});
check("settings", "/settings", "kategoriden ayara, oradan sayfasına gidilir; başlık kategoriyi söyler", async (p) => {
  await see(p, /Çıkış yap/);
  assert.equal(await p.getByText("Hesabımı sil", { exact: true }).count(), 0);
  await p.getByText("Gizlilik", { exact: true }).click();
  await p.waitForURL(/settings\/privacy/);
  await p.getByRole("heading", { name: "Gizlilik" }).waitFor();
  await p.getByText("Engellediklerim", { exact: true }).click();
  await see(p, /Kimseyi engellemedin/);
});
check("notification-settings", "/notification-settings", "bildirim tercihi değiştirilebilir", async (p) => {
  const f = p.locator("input[type=checkbox]").first();
  const old = await f.isChecked();
  await f.click();
  assert.equal(await f.isChecked(), !old);
  await f.click();
  assert.equal(await f.isChecked(), old);
});
check("notifications", "/notifications", "eser bildirimi doğru esere gider", async (p) => {
  await text(p, /Elif yeni bir eser paylaştı/).click();
  await go(p, "/creation/30000000-0000-4000-8000-000000000001");
});
check(
  "person/[id]",
  "/person/00000000-0000-4000-8000-000000000001",
  "dış servis yoksa anlaşılır hata verir",
  async (p) => {
    await see(p, /Kişi bilgisi yüklenemedi/);
    assert.equal(await text(p, "Takip et").count(), 0);
  },
);
check("post/[id]", "/post/70000000-0000-4000-8000-000000000001", "gönderiye yorum hazırlama", async (p) => {
  await see(p, "Hafta sonu ne izliyoruz?");
  await comment(p);
});
check(
  "privacy-settings",
  "/privacy-settings",
  "herkese açık hesabın gizlilik ve yorum ayarlarını ayırır",
  async (p) => {
    assert.equal(await p.locator("input[type=checkbox]").first().isChecked(), false);
    assert.equal(await p.getByRole("radio").count(), 2);
  },
);
check("profile-edit", "/profile-edit", "görünen ad değişimi kullanıcı adını korur", async (p) => {
  await enter(p.getByPlaceholder("deniz"), "Deniz Y.");
  await see(p, /@deniz/);
});
check("reels", "/reels", "dış servis kapalıyken oynatıcı yerine durum gösterilir", (p) =>
  see(p, /Şu an yüklenemedi|Gösterecek fragman bulunamadı/),
);
check("stats", "/stats", "yıllık özete geçer", async (p) => {
  await text(p, "Yıl özetini aç").click();
  await go(p, "/year-summary");
});
check(
  "user-library",
  "/user-library?userId=00000000-0000-4000-8000-0000000000a2&name=Elif",
  "diğer kullanıcının boş rafında benim kitaplarım görünmez",
  async (p) => {
    await see(p, "Burada bir şey yok.");
    assert.equal(await text(p, "Kızıl Dosya").count(), 0);
  },
);
check("user/[username]", "/user/elif", "kullanıcıdan eserine geçer", async (p) => {
  await text(p, "Kıyı Yazıları").click();
  await go(p, "/creation/30000000-0000-4000-8000-000000000001");
});
check("video-import", "/video-import", "Letterboxd seçimi dosya talimatını değiştirir", async (p) => {
  await text(p, "Letterboxd").click();
  await see(p, "Letterboxd veri sayfası");
  assert.equal(await text(p, "Netflix izleme etkinliği").count(), 0);
});
check(
  "voice",
  "/voice?kind=group&id=90000000-0000-4000-8000-000000000001&name=Film",
  "kapalı serviste katılım başarısız olunca tekrar denenebilir",
  async (p) => {
    await text(p, "Katıl").click();
    await see(p, "Testte kapalı");
    await see(p, "Katıl");
  },
);
check(
  "s/[kind]/[id]",
  "/s/list/80000000-0000-4000-8000-000000000001",
  "ziyaretçi var olmayan paylaşımda önceki içeriği göremez",
  async (p) => {
    await see(p, "Yaz listem");
    await open(p, "/s/list/80000000-0000-4000-8000-000000000099");
    await see(p, /Bu bağlantı artık geçerli değil/);
    assert.equal(await text(p, "Yaz listem").count(), 0);
  },
);
