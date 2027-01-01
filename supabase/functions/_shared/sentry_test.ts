import { assertEquals, assert } from "jsr:@std/assert@1";
import { buildEvent, functionName } from "./sentry.ts";

Deno.test("functionName: Supabase yolu ve yerel yol", () => {
  assertEquals(functionName("https://x.supabase.co/functions/v1/home?lang=en"), "home");
  assertEquals(functionName("http://localhost:9000/search/extra"), "search");
});

Deno.test("buildEvent: kişisel veri taşımaz, hata bilgisi doğru", () => {
  const ev = buildEvent(new TypeError("boom"), { fn: "home", method: "POST", status: 500 });
  assertEquals(ev.exception.values[0], { type: "TypeError", value: "boom" });
  assertEquals(ev.tags.function, "home");
  assertEquals(ev.tags.status, "500");
  assertEquals(ev.event_id.length, 32);
  const s = JSON.stringify(ev);
  // Alan adına bakılır: hata yolundaki klasör adı ("/home/user/…") kişisel veri değildir.
  assert(!/"user[^"]*":/i.test(s), "kullanıcı alanı olmamalı");
  assert(!("request" in ev), "istek ayrıntısı olmamalı");
});

Deno.test("buildEvent: Error olmayan değerler", () => {
  assertEquals(buildEvent("metin", { fn: "x" }).exception.values[0].value, "metin");
  assertEquals(buildEvent({ a: 1 }, { fn: "x" }).exception.values[0].value, '{"a":1}');
});
