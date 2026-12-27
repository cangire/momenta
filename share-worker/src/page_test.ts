import { assert, assertEquals, assertFalse, assertStringIncludes } from "jsr:@std/assert@1";

import { type Env, fetchPreview, handle } from "./index.ts";
import { esc, parseSharePath, pickLang, renderPage, summary } from "./page.ts";

const env: Env = {
  SUPABASE_URL: "https://db.example",
  SUPABASE_PUBLISHABLE_KEY: "pk",
  WEB_URL: "https://web.example",
  SITE_URL: "https://mymomenta.app",
  FALLBACK_IMAGE: "https://web.example/og.png",
};
const config = { webUrl: env.WEB_URL, siteUrl: env.SITE_URL, appStoreUrl: null, fallbackImage: env.FALLBACK_IMAGE };

const list = {
  kind: "list" as const,
  title: "En iyi <script>alert(1)</script> filmler",
  description: null,
  owner: "Can",
  count: 3,
  items: [
    { title: "Dune", posterUrl: "https://img.example/dune.jpg" },
    { title: "Kötü", posterUrl: "javascript:alert(1)" },
    { title: "Yok", posterUrl: null },
  ],
};

/** Supabase'i taklit eden fetch: çağrıyı kaydeder, verilen yanıtı döndürür. */
function fakeFetch(body: unknown, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  return { f, calls };
}

Deno.test("parseSharePath: geçerli türler, kodlanmış kimlik, geçersizler null", () => {
  assertEquals(parseSharePath("/s/list/abc-123"), { kind: "list", id: "abc-123" });
  assertEquals(parseSharePath("/s/user/can%20g/"), { kind: "user", id: "can g" });
  assertEquals(parseSharePath("/s/other/x"), null);
  assertEquals(parseSharePath("/s/list/"), null);
  assertEquals(parseSharePath("/s/list/a/b"), null);
  assertEquals(parseSharePath("/privacy"), null);
  assertEquals(parseSharePath("/s/list/%E0%A4%A"), null);
  assertEquals(parseSharePath(`/s/list/${"x".repeat(101)}`), null);
});

Deno.test("pickLang: Türkçe öncelikli, İngilizce önce gelirse İngilizce", () => {
  assertEquals(pickLang(null), "tr");
  assertEquals(pickLang("tr-TR,tr;q=0.9,en;q=0.8"), "tr");
  assertEquals(pickLang("en-US,en;q=0.9"), "en");
  assertEquals(pickLang("de-DE,en;q=0.8,tr;q=0.5"), "en");
  assertEquals(pickLang("de-DE"), "tr");
});

Deno.test("esc: HTML özel karakterleri", () => {
  assertEquals(esc(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

Deno.test("summary: liste görseli ilk https posterden, spoiler'lı anlıkta görsel yok", () => {
  assertEquals(summary(list, "tr").image, "https://img.example/dune.jpg");
  assertEquals(summary(list, "tr").description, "Can paylaştı · 3 içerik");
  const meme = { kind: "meme" as const, author: "Ali", hasSpoiler: true, imageUrl: "https://img.example/m.jpg" };
  assertEquals(summary(meme, "en").image, null);
  assertEquals(summary(meme, "en").description, "Contains spoilers");
  assertEquals(summary(null, "tr").title, "Momenta");
});

Deno.test("renderPage: içerik kaçışlı, güvensiz görsel yok, og etiketleri ve uygulama bağlantısı", () => {
  const html = renderPage({ kind: "list", id: "a b" }, list, { lang: "tr", invite: false, config });
  assertFalse(html.includes("<script>alert(1)</script>"));
  assertStringIncludes(html, "En iyi &lt;script&gt;");
  assertFalse(html.includes("javascript:"));
  assertStringIncludes(html, '<meta property="og:image" content="https://img.example/dune.jpg">');
  assertStringIncludes(html, '<meta property="og:url" content="https://mymomenta.app/s/list/a%20b">');
  assertStringIncludes(html, 'href="momenta://s/list/a%20b"');
  assertStringIncludes(html, 'href="https://web.example/s/list/a%20b"');
  assertStringIncludes(html, "Momenta yakında App Store&#39;da.");
  assert(html.length < 20_000, `sayfa ${html.length} bayt`);
});

Deno.test("renderPage: davet metni ve davet parametresi bağlantılarda; App Store düğmesi", () => {
  const user = { kind: "user" as const, name: "Can", username: "can", followers: 2, library: 10, covers: [] };
  const html = renderPage({ kind: "user", id: "can" }, user, {
    lang: "en",
    invite: true,
    config: { ...config, appStoreUrl: "https://apps.apple.com/app/id1" },
  });
  assertStringIncludes(html, "Can is inviting you to Momenta");
  assertStringIncludes(html, 'href="momenta://s/user/can?invite=1"');
  assertStringIncludes(html, 'href="https://web.example/s/user/can?invite=1"');
  assertStringIncludes(html, 'href="https://apps.apple.com/app/id1"');
  assertStringIncludes(html, '<meta property="og:image" content="https://web.example/og.png">');
});

Deno.test("fetchPreview: share_preview RPC'si herkese açık anahtarla; boş yanıt null", async () => {
  const { f, calls } = fakeFetch({});
  assertEquals(await fetchPreview(env, "list", "x", f), null);
  assertEquals(calls[0].url, "https://db.example/rest/v1/rpc/share_preview");
  assertEquals(JSON.parse(String(calls[0].init?.body)), { p_kind: "list", p_id: "x" });
  assertEquals((calls[0].init?.headers as Record<string, string>).apikey, "pk");
  assertEquals(await fetchPreview(env, "list", "x", fakeFetch(null).f), null);
});

Deno.test("handle: paylaşım sayfası 200 ve önbellek; bulunamayan 404; hata 503", async () => {
  const ok = await handle(new Request("https://mymomenta.app/s/list/1"), env, fakeFetch(list).f);
  assertEquals(ok.status, 200);
  assertEquals(ok.headers.get("content-type"), "text/html; charset=utf-8");
  assertEquals(ok.headers.get("cache-control"), "public, max-age=300");
  assertStringIncludes(await ok.text(), "Dune");

  const missing = await handle(new Request("https://mymomenta.app/s/list/1"), env, fakeFetch(null).f);
  assertEquals(missing.status, 404);
  assertEquals(missing.headers.get("cache-control"), "no-store");
  assertStringIncludes(await missing.text(), "artık geçerli değil");

  const down = await handle(new Request("https://mymomenta.app/s/list/1"), env, fakeFetch({}, 500).f);
  assertEquals(down.status, 503);
  await down.body?.cancel();
});

Deno.test("handle: paylaşım dışı adresler tam web uygulamasına yönlenir", async () => {
  const { f, calls } = fakeFetch(list);
  const r = await handle(new Request("https://mymomenta.app/kvkk?x=1"), env, f);
  assertEquals(r.status, 302);
  assertEquals(r.headers.get("location"), "https://web.example/kvkk?x=1");
  assertEquals(calls.length, 0);
});

Deno.test("handle: uygulama bağlantısı dosyaları expo.app'ten JSON olarak, yönlendirmesiz", async () => {
  const { f, calls } = fakeFetch({ applinks: { details: [] } });
  const r = await handle(new Request("https://mymomenta.app/.well-known/apple-app-site-association"), env, f);
  assertEquals(r.status, 200);
  assertEquals(r.headers.get("content-type"), "application/json");
  assertEquals(await r.json(), { applinks: { details: [] } });
  assertEquals(calls[0].url, "https://web.example/.well-known/apple-app-site-association");

  const missing = await handle(
    new Request("https://mymomenta.app/.well-known/assetlinks.json"),
    env,
    fakeFetch({}, 404).f,
  );
  assertEquals(missing.status, 404);
  await missing.body?.cancel();

  const other = await handle(new Request("https://mymomenta.app/.well-known/security.txt"), env, f);
  assertEquals(other.status, 302);
});

Deno.test("grup daveti: ad kaçışlı, web'de katılma uygulamanın adresinde; geçersiz bağlantıda düğme yok", () => {
  assertEquals(parseSharePath("/s/group/abc123"), { kind: "group", id: "abc123" });
  const share = { kind: "group" as const, id: "abc123" };
  const group = { kind: "group" as const, name: "Cuma <b>gecesi</b>", count: 4 };
  const html = renderPage(share, group, { lang: "tr", invite: false, config });
  assertStringIncludes(html, "Cuma &lt;b&gt;gecesi&lt;/b&gt; grubuna davetlisin");
  assertStringIncludes(html, "4 üye");
  assertStringIncludes(html, 'href="momenta://s/group/abc123"');
  // Mağazada değilken web'de katılma öne geçer; mağazaya çıkınca uygulama.
  assertStringIncludes(html, '<a class="btn primary" href="https://mymomenta.app/join/abc123"');
  assertFalse(html.includes("bir kez daha dokun"));
  const inStore = renderPage(share, group, {
    lang: "tr",
    invite: false,
    config: { ...config, appStoreUrl: "https://apps.apple.com/app/id1" },
  });
  assertStringIncludes(inStore, '<a class="btn primary" href="momenta://s/group/abc123"');
  assertStringIncludes(inStore, "bir kez daha dokun");
  const gone = renderPage(share, null, { lang: "tr", invite: false, config });
  assertStringIncludes(gone, "süresi dolmuş");
  assertFalse(gone.includes("momenta://"));
  assertFalse(gone.includes("/join/"));
});
