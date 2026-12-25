// mymomenta.app web uygulaması: dosyalar doğrudan sunulur (Worker çalışmaz); burası yalnızca karşılığı olmayan adresler
// için. /library gibi sayfa adresleri index.html alır. Eski bir sürümün artık olmayan betiği ise 404 alır: index.html
// dönseydi tarayıcı onu betik sanıp ("Unexpected token '<'") uzun süre önbellekte tutardı (public/_headers).

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
}

const FILES = ["/_expo/", "/assets/"];

/** public/_headers ile aynı: betiğin döndürdüğü yanıtlarda da bulunsun. */
export const SECURITY: Record<string, string> = {
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

export async function handle(req: Request, env: Env): Promise<Response> {
  const res = await route(req, env);
  // Gelen yanıtın başlıkları değiştirilemez: kopyası döner.
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
  return out;
}

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (FILES.some((p) => url.pathname.startsWith(p)))
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  return env.ASSETS.fetch(new Request(new URL("/", url), req));
}

export default { fetch: handle };
