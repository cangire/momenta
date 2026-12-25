import { assertEquals } from "jsr:@std/assert@1";

import { handle, SECURITY } from "./index.ts";

const asked: string[] = [];
const env = {
  ASSETS: {
    fetch: (r: Request) => {
      asked.push(new URL(r.url).pathname);
      return Promise.resolve(new Response("<html>"));
    },
  },
};
const get = (path: string, method = "GET") => handle(new Request(`https://mymomenta.app${path}`, { method }), env);

Deno.test("sayfa adresleri index.html alır", async () => {
  const r = await get("/library?x=1");
  assertEquals([r.status, await r.text(), asked.at(-1)], [200, "<html>", "/"]);
});

Deno.test("olmayan betik ve görsel 404 alır, önbelleğe girmez", async () => {
  for (const p of ["/_expo/static/js/web/entry-eski.js", "/assets/x.png"]) {
    const r = await get(p);
    assertEquals([r.status, r.headers.get("cache-control")], [404, "no-store"]);
  }
});

Deno.test("yalnızca okuma", async () => assertEquals((await get("/library", "POST")).status, 405));

Deno.test("güvenlik başlıkları her yanıtta", async () => {
  for (const r of [await get("/library"), await get("/assets/x.png"), await get("/library", "POST")])
    for (const [k, v] of Object.entries(SECURITY)) assertEquals(r.headers.get(k), v);
});
