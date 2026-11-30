import { assertEquals } from "jsr:@std/assert@1";
import { L, lang, langOf, region, regionOf, withLang } from "./i18n.ts";

const req = (h: Record<string, string>) => new Request("http://localhost/home", { headers: h });

Deno.test("langOf / regionOf", () => {
  assertEquals(langOf(req({ "Accept-Language": "en-US" })), "en");
  assertEquals(langOf(req({})), "tr");
  assertEquals(regionOf(req({ "X-Region": "de" }), "en"), "DE");
  assertEquals(regionOf(req({ "X-Region": "bogus" }), "en"), "US");
  assertEquals(regionOf(req({}), "tr"), "TR");
});

Deno.test("withLang: istek boyunca dil ve bölge, hata 500 olarak döner", async () => {
  const h = withLang(() => new Response(JSON.stringify({ l: lang(), r: region(), t: L("merhaba", "hello") })));
  const body = await (await h(req({ "Accept-Language": "en", "X-Region": "GB" }))).json();
  assertEquals(body, { l: "en", r: "GB", t: "hello" });

  const failing = withLang(() => {
    throw new Error("kaboom");
  });
  const res = await failing(req({}));
  assertEquals(res.status, 500);
  assertEquals((await res.json()).error, "internal_error");
});
