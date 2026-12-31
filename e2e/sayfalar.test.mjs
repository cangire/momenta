// Bütün sayfalar gerçek tarayıcıda açılır: çökme, boş ekran, "yüklenemedi" ya da veritabanı hatası olmamalı.
// Yeni bir sayfa eklenince burada adresi yoksa test kalır.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { after, before, test } from "node:test";

import { disarida, MEDIA, open, signIn, start, tab, visitor } from "./lib.mjs";

const KISI = "00000000-0000-4000-8000-0000000000a";
const GRUP = "90000000-0000-4000-8000-000000000001";

const UYE = {
  "(tabs)/index": "/",
  "(tabs)/search": "/search",
  "(tabs)/feed": "/feed",
  "(tabs)/library": "/library",
  "(tabs)/profile": "/profile",
  activity: `/activity?user=${KISI}1&media=${MEDIA.kitap}`,
  appeals: "/appeals",
  assistant: "/assistant",
  badges: "/badges",
  "bulk-add": "/bulk-add",
  calendar: "/calendar",
  community: "/community",
  "content-types": "/content-types",
  "creation-new": "/creation-new",
  "creation/[id]": "/creation/30000000-0000-4000-8000-000000000001",
  creator: "/creator",
  "data-sources": "/data-sources",
  discover: "/discover",
  episode: `/episode?media=${MEDIA.dizi}&season=1&episode=2`,
  feedback: "/feedback",
  "find-friends": "/find-friends",
  "follow-requests": "/follow-requests",
  follows: "/follows",
  genres: "/genres",
  gifs: "/gifs",
  "group-info": `/group-info?id=${GRUP}`,
  "group-new": "/group-new",
  "group/[id]": `/group/${GRUP}`,
  guide: "/guide",
  inbox: "/inbox",
  "list-edit": "/list-edit?id=80000000-0000-4000-8000-000000000001",
  "list/[id]": "/list/80000000-0000-4000-8000-000000000001",
  "media/[id]": `/media/${MEDIA.film}`,
  "media/[id] dizi": `/media/${MEDIA.dizi}`,
  "media/[id] kitap": `/media/${MEDIA.kitap}`,
  "media/[id] oyun": `/media/${MEDIA.oyun}`,
  membership: "/membership",
  "meme-list": `/meme-list?mediaId=${MEDIA.film}&title=Gece`,
  "meme-new": "/meme-new",
  "meme/[id]": "/meme/40000000-0000-4000-8000-000000000001",
  "music-import": "/music-import",
  muted: "/muted",
  "new-password": "/new-password",
  "not-suggested": "/not-suggested",
  "notification-settings": "/notification-settings",
  notifications: "/notifications",
  "post-new": "/post-new",
  "post/[id]": "/post/70000000-0000-4000-8000-000000000001",
  "privacy-settings": "/privacy-settings",
  "profile-edit": "/profile-edit",
  "recommendation/[id]": "/recommendation/50000000-0000-4000-8000-000000000001",
  settings: "/settings",
  stats: "/stats",
  "steam-linked": "/steam-linked",
  "supporter-theme": "/supporter-theme",
  taste: "/taste",
  upcoming: "/upcoming",
  "user-library": `/user-library?userId=${KISI}2&name=Elif`,
  "user/[username]": "/user/elif",
  "video-import": "/video-import",
  voice: `/voice?kind=group&id=${GRUP}&name=Film`,
  "xbox-linked": "/xbox-linked",
  "year-summary": "/year-summary",
};
const YONETICI = Object.fromEntries(
  [
    "admin",
    "admin-ads",
    "admin-appeals",
    "admin-feedback",
    "admin-members",
    "admin-security",
    "admin-team",
    "admin-usage",
  ].map((p) => [p, `/${p}`]),
);
const ZIYARETCI = {
  "../sign-in": "/sign-in",
  "../terms": "/terms",
  "../privacy": "/privacy",
  "../kvkk": "/kvkk",
  "../legal": "/legal?doc=terms",
  "../delete-account": "/delete-account",
  "../join/[code]": "/join/ornekdavet",
  "../s/[kind]/[id]": "/s/list/80000000-0000-4000-8000-000000000001",
};
/** Bilerek başka sayfaya götürenler. */
const YONLENEN = { "steam-linked": "/library", "xbox-linked": "/library" };
/** Burada açılamayanlar ve nedeni. */
const DISARIDA = {
  "person/[id]": "kişi bilgisi dış servisten gelir",
  reels: "videolar dış servisten gelir",
  "../onboarding": "kayıt akışında deneniyor",
  "../age-check": "yalnızca yaşı sorulmamış hesapta açılır",
  "../auth-callback": "yalnızca giriş sağlayıcısından dönünce açılır",
};

const APP = "apps/mobile/src/app";
let env;
before(async () => (env = await start()));
after(() => env?.stop());

/** Sayfaları dört sekmede gezer; sorunları liste olarak döner. */
async function gez({ page, errors }, sayfalar) {
  await page.waitForTimeout(500);
  const sorun = errors.map((e) => `giriş: ${e}`);
  const kalan = Object.entries(sayfalar);
  const gezgin = async () => {
    const t = await tab(page.context());
    for (let s; (s = kalan.shift());) {
      t.errors.length = 0;
      disarida.delete(t.page);
      await open(t.page, s[1]);
      const yazi = (await t.page.locator("body").innerText()).replace(/\s+/g, " ").trim();
      console.log("SCREEN",s[0], yazi.slice(0,430), await t.page.locator("input,textarea").evaluateAll(els=>els.map(el=>el.placeholder).join("|")));
      if (yazi.length < 10) t.errors.push("boş ekran");
      if (/yüklenemedi/i.test(yazi) && !disarida.has(t.page))
        t.errors.push(`"yüklenemedi" yazıyor: ${yazi.slice(0, 120)}`);
      const adres = new URL(t.page.url()).pathname;
      if (adres !== (YONLENEN[s[0]] ?? new URL(s[1], env.base).pathname))
        t.errors.push(`başka sayfaya gitti: ${adres}`);
      sorun.push(...new Set(t.errors.map((e) => `${s[0]}: ${e}`)));
    }
  };
  await Promise.all([gezgin(), gezgin(), gezgin(), gezgin()]);
  return sorun;
}

test("her sayfanın burada adresi var", () => {
  const var_ = new Set([UYE, YONETICI, ZIYARETCI, DISARIDA].flatMap((o) => Object.keys(o)));
  const dosyalar = readdirSync(APP, { recursive: true })
    .filter((f) => f.endsWith(".tsx") && !/_layout|__tests__/.test(f))
    .map((f) => f.replaceAll("\\", "/").replace(/\.tsx$/, ""))
    .map((f) => (f.startsWith("(app)/") ? f.slice(6) : `../${f}`));
  assert.ok(dosyalar.length > 60);
  assert.deepEqual(
    dosyalar.filter((f) => !var_.has(f)),
    [],
    "e2e/sayfalar.test.mjs içine adresini ekle",
  );
});

test("üyenin gördüğü bütün sayfalar açılır", async () => {
  assert.deepEqual(await gez(await signIn(env, "deniz"), UYE), []);
});

test("yönetici sayfaları açılır", async () => {
  assert.deepEqual(await gez(await signIn(env, "mert"), YONETICI), []);
});

test("oturumsuz ziyaretçinin gördüğü sayfalar açılır", async () => {
  const v = await visitor(env);
  await open(v.page, "/sign-in");
  assert.deepEqual(await gez(v, ZIYARETCI), []);
});
