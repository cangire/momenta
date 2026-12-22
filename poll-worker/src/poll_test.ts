import { assertEquals, assertMatch, assertStringIncludes } from "jsr:@std/assert@1";

import { type Env, handle } from "./index.ts";
import { MODES } from "./options.ts";
import { parseVote, tally } from "./votes.ts";

const voter = "0b7e4a52-1111-4222-8333-444455556666";
const env = (seen: unknown[][] = [], success = true): Env => ({
  DB: {
    prepare: () => ({
      bind(...args) {
        seen.push(args);
        return this;
      },
    }),
    batch: (list) => Promise.resolve(list.map(() => ({ results: [{ gece: "C", gunduz: null, n: 4 }] }))),
  },
  LIMIT: { limit: () => Promise.resolve({ success }) },
});
const req = (path: string, init?: RequestInit) => new Request(`https://mymomenta.app${path}`, init);

Deno.test("oy: tek mod yeter; bilinmeyen renk, boş oy ve bozuk numara reddedilir", () => {
  assertEquals(parseVote({ voter, gece: "C" }), { voter, gece: "C", gunduz: null });
  assertEquals(parseVote({ voter, gece: "C", gunduz: "Z" }), null);
  assertEquals(parseVote({ voter }), null);
  assertEquals(parseVote({ voter: "x", gece: "A" }), null);
  assertEquals(parseVote("A"), null);
});

Deno.test("sayım: modlar ayrı, oy almayan seçenek 0", () => {
  const r = tally([
    { gece: "A", gunduz: "C", n: 3 },
    { gece: "A", gunduz: null, n: 2 },
  ]);
  assertEquals([r.toplam, r.gece.A, r.gunduz.C, r.gunduz.A], [5, 5, 3, 0]);
});

Deno.test("sayfa: bütün seçenekler, önizleme görseli ve betik izni; ?fbclid ile de açılır", async () => {
  const res = await handle(req("/anket?fbclid=1"), env());
  const html = await res.text();
  assertEquals(html.match(/type="radio"/g)?.length, MODES.flatMap((m) => m.options).length);
  assertStringIncludes(html, "https://mymomenta.app/anket/og.png");
  const nonce = html.match(/script nonce="([^"]+)"/)![1];
  assertStringIncludes(res.headers.get("content-security-policy")!, `'nonce-${nonce}'`);
});

Deno.test("oy yalnızca kendi sayfamızdan ve sınır içinde yazılır; diğer adresler ankete döner", async () => {
  const seen: unknown[][] = [];
  const post = (origin: string, body: unknown) =>
    req("/anket/oy", { method: "POST", headers: { origin }, body: JSON.stringify(body) });
  const own = "https://mymomenta.app";
  assertEquals((await handle(post("https://baska.site", { voter, gece: "C" }), env(seen))).status, 403);
  assertEquals((await handle(post(own, { voter }), env(seen))).status, 400);
  assertEquals((await handle(post(own, { voter, gece: "C" }), env(seen, false))).status, 429);
  assertEquals(seen.length, 0);
  const ok = await handle(post(own, { voter, gece: "C" }), env(seen));
  assertEquals([ok.status, (await ok.json()).gece.C], [200, 4]);
  assertEquals(seen[0].slice(0, 3), [voter, "C", null]);
  assertMatch((await handle(req("/anketler"), env())).headers.get("location")!, /\/anket$/);
});

Deno.test("yazılar okunur: her renkte kontrast en az 4,5", () => {
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const o of MODES.flatMap((m) => m.options)) {
    for (const [a, b] of [
      [o.text, o.surface],
      [o.muted, o.surface],
      [o.accent, o.bg],
      [o.fillText, o.fill],
    ]) {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      assertEquals((hi + 0.05) / (lo + 0.05) >= 4.5, true, `${o.name} ${a}/${b}`);
    }
  }
});
