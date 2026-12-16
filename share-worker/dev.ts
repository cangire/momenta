// Yerel deneme: Worker'ı Deno sunucusuyla gerçek veriyle çalıştırır (wrangler gerekmez).
//   npx -y deno@2 run --allow-net --allow-read=share-worker share-worker/dev.ts   → http://localhost:8787/s/user/<kullanıcı adı>
import { handle } from "./src/index.ts";

const toml = await Deno.readTextFile(new URL("./wrangler.toml", import.meta.url));
const vars = Object.fromEntries(
  [...toml.split("[vars]")[1].matchAll(/^([A-Z_]+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]),
);
Deno.serve({ port: 8787 }, (req) => handle(req, vars as never));
