// Ana akışlar, gerçek tarayıcıda ve gerçek veritabanıyla: kullanıcı gibi basar, sonra sayfayı yenileyip kaydı arar.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { MEDIA, open, signIn, start, visitor } from "./lib.mjs";

let env;
before(async () => (env = await start()));
after(() => env?.stop());

const GRUP = "/group/90000000-0000-4000-8000-000000000001";
const clean = (errors) => assert.deepEqual(errors, [], "sayfa ya da veritabanı hatası");

test("kayıt ol, kullanıcı adı seç, uygulamaya gir", async () => {
  const { page, errors } = await visitor(env);
  await page.goto("/sign-in");
  await page.getByText("Hesabın yok mu? Kayıt ol").click();
  await page.getByTestId("terms-checkbox").click();
  await page.getByTestId("auth-email").fill("yeni@ornek.test");
  await page.getByTestId("auth-password").fill("yeni-sifre-2026");
  await page.getByTestId("auth-submit").click();
  await page.getByPlaceholder("kullanici_adi", { exact: true }).fill("yeni_kisi");
  await page.getByTestId("onboarding-birth-year").fill("1995");
  await page.getByText("Devam", { exact: true }).click();
  await page.waitForURL((u) => !/onboarding|sign-in/.test(u.pathname));
  await open(page, "/profile");
  await page.getByText("@yeni_kisi").first().waitFor();
  clean(errors);
});

test("yanlış şifre girişi açmaz, nedenini söyler", async () => {
  const { page } = await visitor(env);
  await page.goto("/sign-in");
  await page.getByTestId("terms-checkbox").click();
  await page.getByTestId("auth-email").fill("deniz@ornek.test");
  await page.getByTestId("auth-password").fill("yanlis-sifre-1");
  await page.getByTestId("auth-submit").click();
  await page.getByText("E-posta veya şifre hatalı.").waitFor();
});

test("filmi bitir: kutu çıkar, yenileyince kütüphanede bitmiş durur", async () => {
  const { page, errors } = await signIn(env, "deniz");
  await open(page, `/media/${MEDIA.film}`);
  // Kutu kayıt bitmeden çıkar; yenilemeden önce kaydın sunucuya ulaşması beklenir.
  const kayit = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/user_library"));
  await page.getByText("İzledim", { exact: true }).first().click();
  await page.getByTestId("finished-banner").getByTestId("momo-happy").waitFor();
  assert.ok((await kayit).ok());
  await page.reload();
  await page.getByTestId("finished-banner").waitFor();
  clean(errors);
});

test("listeye eklerken Momo susar; başlayınca söz söyler (yapay zekâ yokken hazır cümle), sonra kaybolur", async () => {
  const { page, errors } = await signIn(env, "deniz");
  await open(page, `/media/${MEDIA.oyun}`);
  const soz = page.getByTestId("momo-says");
  await page.getByText("Oynayacağım", { exact: true }).first().click();
  await page.waitForTimeout(5000);
  assert.equal(await soz.count(), 0);
  await page.getByText("Oynuyorum", { exact: true }).first().click();
  await soz.getByText("“Minik Orman”", { exact: false }).waitFor();
  // Söz dururken durum düğmeleri basılabilir: üstlerini kapatmaz.
  await page.getByText("Oynayacağım", { exact: true }).first().click({ trial: true });
  await soz.waitFor({ state: "detached" });
  clean(errors);
});

test("dizide Momo sezon ortasında susar, sezon bitince konuşur", async () => {
  const { page, errors } = await signIn(env, "deniz");
  const soz = page.getByTestId("momo-says");
  await open(page, `/media/${MEDIA.dizi}`);
  const sonraki = page.getByText(/^(İlk|Sonraki) bölümü izledim$/).first();
  const ilerle = async () => {
    const kayit = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/user_library"));
    await sonraki.click();
    assert.ok((await kayit).ok());
  };
  await ilerle();
  await soz.waitFor();
  await soz.waitFor({ state: "detached" });
  for (let i = 2; i <= 7; i++) await ilerle();
  await page.waitForTimeout(1500);
  assert.equal(await soz.count(), 0);
  await ilerle();
  await soz.getByText("1. sezon", { exact: false }).waitFor();
  clean(errors);
});

test("yarıda kalmış dizide 1. sezona dönünce sorulur, geldiği yer saklanır ve oraya dönülür", async () => {
  const { page, errors } = await signIn(env, "deniz");
  await open(page, `/media/${MEDIA.dizi}`);
  const kaydet = async (dokun) => {
    const kayit = page.waitForResponse(
      (r) => r.request().method() !== "GET" && /user_library|restart_at/.test(r.url()),
    );
    await dokun();
    assert.ok((await kayit).ok());
  };
  const birinci = page.getByText("1. sezon", { exact: true }).first();
  await page.getByText("Kaldığın yeri yaz").click();
  await page.getByLabel("Sezon", { exact: true }).fill("2");
  await page.getByLabel("Bölüm", { exact: true }).fill("3");
  await kaydet(() => page.getByText("Buraya kadar izledim").click());
  await page.getByText("2. sezon · 3. bölüm").waitFor();
  await birinci.click();
  await kaydet(() => page.getByText("Evet, buradan başla: 1. sezon").click());
  await page.getByText("1. sezon · başlamadın").waitFor();
  assert.equal(await page.getByTestId("finished-banner").count(), 0);
  // Sayfa yeniden açılınca da duruyor.
  await open(page, `/media/${MEDIA.dizi}`);
  const don = page.getByText("Geldiğin yere dön: 2. sezon 3. bölüm");
  await kaydet(() => don.click());
  await page.getByText("2. sezon · 3. bölüm").waitFor();
  assert.equal(await don.count(), 0);
  clean(errors);
});

test("kişi arama: @ ve büyük İ ile yazınca da bulur", async () => {
  const { page, errors } = await signIn(env, "deniz");
  await open(page, "/find-friends");
  await page.getByPlaceholder("İsim ya da kullanıcı adı…").fill("@ELİF");
  const sonuc = page.getByTestId("people-results");
  await sonuc.getByText("Takip ediliyor ✓").waitFor();
  await sonuc.getByText("@elif").click();
  await page.waitForURL(/\/user\/elif/);
  // Geri dönüp kutu boşalınca son baktıkların arasında.
  await page.goBack();
  await page.getByPlaceholder("İsim ya da kullanıcı adı…").fill("");
  await page.getByTestId("recent-people").getByText("@elif").waitFor();
  clean(errors);
});

test("engellenen aramada çıkmaz; Ayarlar'daki listeden engeli kalkınca yeniden çıkar", async () => {
  const { page, errors } = await signIn(env, "deniz");
  await open(page, "/user/mert");
  // Webde menü sırayla sorulur: "Paylaş?" ve "Sessize al?" hayır, "Engelle?" ve onayı evet.
  page.on("dialog", (d) => (/Engelle\?|engellensin mi/.test(d.message()) ? d.accept() : d.dismiss()));
  await page.getByText("•••").click();
  await page.getByText("Bu kullanıcıyı engelledin.").waitFor();
  await open(page, "/find-friends");
  const kutu = page.getByPlaceholder("İsim ya da kullanıcı adı…");
  await kutu.fill("mert");
  await page.getByText("Bu adla kimse bulunamadı", { exact: false }).waitFor();
  await open(page, "/blocked");
  const silindi = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().includes("/blocks"));
  await page.getByRole("button", { name: "Engeli kaldır" }).click();
  assert.ok((await silindi).ok());
  await page.getByText("Kimseyi engellemedin", { exact: false }).waitFor();
  await open(page, "/find-friends");
  await kutu.fill("mert");
  await page.getByTestId("people-results").getByText("@mert").waitFor();
  clean(errors);
});

test("Momo'nun kuyruğu ilk turdan sonra da oynar", async () => {
  const { page } = await signIn(env, "deniz");
  const uc = page.getByTestId("momo-tail").first().locator("div").last();
  await uc.waitFor({ state: "attached" });
  // Bir tur 3 saniye: ikinci turda duruş hâlâ değişiyor mu?
  await page.waitForTimeout(4000);
  const yer = () => uc.evaluate((e) => JSON.stringify(e.getBoundingClientRect()));
  const once = await yer();
  await page.waitForTimeout(400);
  assert.notEqual(await yer(), once);
});

test("asistanda Momo sevilir: tepki verir, sayfa zıplamaz, sonra karşılamaya döner", async () => {
  const { page, errors } = await signIn(env, "deniz");
  // Gece uyur ve sevilince kızar: sonuç testin çalıştığı saate bağlı olmasın.
  await page.addInitScript(() => (Date.prototype.getHours = () => 12));
  await open(page, "/assistant");
  const alt = page.getByText("Ne istediğini anlat", { exact: false });
  const once = (await alt.boundingBox()).y;
  await page.getByLabel("Momo'yu sev").click();
  // Tepkiler karışık sırayla gelir: hangisi olduğu değil, karşılamanın yerini alıp geri vermesi denenir.
  const selam = page.getByText("Ben Momo. Bugün ne yapmak istersin?");
  const gizli = (el) => el.getAttribute("aria-hidden");
  assert.equal(await gizli(selam), "true");
  assert.equal((await alt.boundingBox()).y, once);
  await page.waitForTimeout(3500);
  assert.notEqual(await gizli(selam), "true");
  clean(errors);
});

test("bölüme yorum yaz: başkası görür", async () => {
  const path = `/episode?media=${MEDIA.dizi}&season=1&episode=1`;
  const deniz = await signIn(env, "deniz");
  await open(deniz.page, path);
  await deniz.page.getByPlaceholder("Yorum yaz…").fill("Fenerin ışığı üç kez yandı");
  await deniz.page.getByText("Gönder", { exact: true }).click();
  // Kutudaki yazı değil, yayınlanan yorum: gönderilince kutu boşalır.
  await deniz.page
    .locator(":not(textarea)", { hasText: /^Fenerin ışığı üç kez yandı$/ })
    .first()
    .waitFor();
  clean(deniz.errors);
  const elif = await signIn(env, "elif");
  await open(elif.page, path);
  // Elif bu bölüme gelmedi: yorum spoiler korumasıyla kapalı gelir, dokununca açılır.
  await elif.page.getByText("Spoiler olabilir", { exact: false }).first().click();
  await elif.page.getByText("Fenerin ışığı üç kez yandı").waitFor();
  clean(elif.errors);
});

test("grupta mesaj gönder: başkası görür", async () => {
  const deniz = await signIn(env, "deniz");
  await open(deniz.page, GRUP);
  await deniz.page.getByTestId("group-input").fill("Saat sekizde bekliyorum");
  await deniz.page.getByTestId("group-send").click();
  await deniz.page
    .locator(":not(textarea)", { hasText: /^Saat sekizde bekliyorum$/ })
    .first()
    .waitFor();
  clean(deniz.errors);
  const elif = await signIn(env, "elif");
  await open(elif.page, GRUP);
  await elif.page.getByText("Saat sekizde bekliyorum").waitFor();
  clean(elif.errors);
});

test("ankete oy ver: yenileyince oy durur", async () => {
  const { page, errors } = await signIn(env, "mert");
  await open(page, GRUP);
  const poll = page.getByTestId("poll-card");
  await poll.getByRole("radio", { name: "Tuzlu Rüzgâr" }).click();
  await poll.getByRole("radio", { name: "Tuzlu Rüzgâr, yüzde 100, 1 oy" }).waitFor();
  await open(page, GRUP);
  await poll.getByRole("radio", { name: "Tuzlu Rüzgâr, yüzde 100, 1 oy" }).waitFor();
  clean(errors);
});

test("gizli liste başkasına görünmez", async () => {
  const { page } = await signIn(env, "elif");
  await open(page, "/list/80000000-0000-4000-8000-000000000001");
  await page.getByText("Yaz listem").first().waitFor();
  await open(page, "/list/80000000-0000-4000-8000-000000000002");
  assert.equal(await page.getByText("Gizli liste").count(), 0);
});
