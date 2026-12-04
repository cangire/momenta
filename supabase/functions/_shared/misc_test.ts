import { assertEquals, assertMatch } from "jsr:@std/assert@1";
import { baseShop } from "./itad.ts";
import { isoDurationMinutes } from "./itunes.ts";
import { buildOpenIdUrl } from "./steam.ts";

Deno.test("isoDurationMinutes: ISO 8601 süre → dakika", () => {
  assertEquals(isoDurationMinutes("PT21H2M4S"), 1262);
  assertEquals(isoDurationMinutes("P1DT1H"), 1500);
  assertEquals(isoDurationMinutes("PT45M"), 45);
  assertEquals(isoDurationMinutes("PT0S"), null);
  assertEquals(isoDurationMinutes("12 saat"), null);
  assertEquals(isoDurationMinutes(null), null);
});

Deno.test("baseShop: bölge son eki atılır", () => {
  assertEquals(baseShop("Steam"), "Steam");
  assertEquals(baseShop("GamersGate UK"), "GamersGate");
  assertEquals(baseShop("Humble Store TR"), "Humble Store");
});

Deno.test("buildOpenIdUrl: Steam OpenID 2.0 giriş adresi", () => {
  const url = new URL(buildOpenIdUrl("https://ornek.app/cb", "https://ornek.app"));
  assertEquals(url.origin + url.pathname, "https://steamcommunity.com/openid/login");
  assertEquals(url.searchParams.get("openid.mode"), "checkid_setup");
  assertEquals(url.searchParams.get("openid.return_to"), "https://ornek.app/cb");
  assertEquals(url.searchParams.get("openid.realm"), "https://ornek.app");
  assertMatch(url.searchParams.get("openid.identity")!, /identifier_select$/);
});
