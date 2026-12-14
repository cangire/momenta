import { assert } from "jsr:@std/assert@1";
import { cors } from "./cors.ts";

Deno.test("cors: istemcinin özel başlıkları izinli", () => {
  for (const h of ["authorization", "apikey", "content-type", "x-region", "x-title-mode"]) {
    assert(cors["Access-Control-Allow-Headers"].split(", ").includes(h), h);
  }
});

Deno.test("cors: izin listesi yalnızca _shared/cors.ts'te (ikinci bir kopya web'de istekleri engeller)", async () => {
  const root = new URL("../", import.meta.url);
  const copies: string[] = [];
  for await (const dir of Deno.readDir(root)) {
    if (!dir.isDirectory) continue;
    for await (const f of Deno.readDir(new URL(`${dir.name}/`, root))) {
      if (!f.name.endsWith(".ts") || f.name.endsWith("_test.ts")) continue;
      const path = `${dir.name}/${f.name}`;
      if (path === "_shared/cors.ts") continue;
      if ((await Deno.readTextFile(new URL(path, root))).includes("Access-Control-Allow-Headers")) copies.push(path);
    }
  }
  assert(copies.length === 0, `Ayrı CORS listesi: ${copies.join(", ")}`);
});
