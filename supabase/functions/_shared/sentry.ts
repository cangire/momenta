// Sunucu hata takibi: SDK'sız, Sentry'nin envelope uç noktasına doğrudan gönderim (soğuk başlangıca yük bindirmez).
// SENTRY_DSN tanımlı değilse hiçbir şey yapmaz. withLang her isteği sarar; fırlatılan hatalar ve 5xx yanıtlar
// otomatik raporlanır. Kişisel veri gönderilmez: sorgu dizesi, gövde, başlıklar ve kullanıcı kimliği yok.

type Dsn = { endpoint: string; key: string; raw: string };

function parseDsn(raw: string | undefined): Dsn | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const project = u.pathname.replace(/^\//, "");
    if (!u.username || !project) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${project}/envelope/`, key: u.username, raw };
  } catch {
    return null;
  }
}

const dsn = parseDsn(Deno.env.get("SENTRY_DSN"));

/** İstek yolundan fonksiyon adı (/functions/v1/<ad>/… ya da /<ad>/…). */
export function functionName(url: string): string {
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  const i = parts.indexOf("v1");
  return (i >= 0 ? parts[i + 1] : parts[0]) ?? "unknown";
}

export function buildEvent(err: unknown, ctx: { fn: string; method?: string; status?: number }) {
  const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : JSON.stringify(err));
  return {
    event_id: crypto.randomUUID().replaceAll("-", ""),
    timestamp: Date.now() / 1000,
    platform: "javascript",
    level: "error",
    environment: "production",
    server_name: ctx.fn,
    transaction: ctx.fn,
    tags: { runtime: "supabase-edge", function: ctx.fn, ...(ctx.status ? { status: String(ctx.status) } : {}) },
    exception: { values: [{ type: e.name || "Error", value: e.message.slice(0, 1000) }] },
    extra: { stack: e.stack?.slice(0, 4000), method: ctx.method },
  };
}

function send(event: ReturnType<typeof buildEvent>) {
  if (!dsn) return Promise.resolve();
  const body = [
    JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString(), dsn: dsn.raw }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");
  const p = fetch(dsn.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-sentry-envelope",
      "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=momenta-edge/1.0`,
    },
    body,
    signal: AbortSignal.timeout(3000),
  })
    .then(() => {})
    .catch(() => {});
  // Yanıtı bekletmeden gönder (Supabase Edge Runtime).
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p);
  return p;
}

/** Elle yakalanan hatalar için (catch içinde yutulup 200 dönen yerler). */
export function captureError(err: unknown, fn = "unknown") {
  console.error(err);
  return send(buildEvent(err, { fn }));
}

/** İstek sarmalayıcı: fırlatılan hatayı raporlayıp 500 döner; 5xx yanıtları da raporlar. */
export function withErrors(handler: (req: Request) => Response | Promise<Response>) {
  return async (req: Request) => {
    const fn = functionName(req.url);
    try {
      const res = await handler(req);
      if (res.status >= 500 && res.status !== 503) {
        const text = await res.clone().text().catch(() => "");
        send(buildEvent(new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`), { fn, method: req.method, status: res.status }));
      }
      return res;
    } catch (err) {
      console.error(err);
      send(buildEvent(err, { fn, method: req.method }));
      return new Response(JSON.stringify({ error: "internal_error" }), {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
        },
      });
    }
  };
}
