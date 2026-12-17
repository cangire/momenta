// Cloudflare Worker: mymomenta.app/s/<tür>/<kimlik> paylaşım sayfaları.
// Tam web uygulaması ~1,6 MB indirir; bu sayfa sunucuda üretilen ~10 KB HTML'dir ve bağlantı önizlemeleri (WhatsApp,
// X, Instagram) için og:* etiketlerini taşır. Veri, uygulamanın da kullandığı herkese açık `share_preview` RPC'sinden
// (yalnızca paylaşılmasına izin verilen, herkese açık bilgiler) gelir. Diğer her adres tam web uygulamasına yönlenir.
// Kurulum ve yayın: share-worker/wrangler.toml.

import { parseSharePath, pickLang, type Preview, renderPage } from "./page.ts";

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  WEB_URL: string;
  SITE_URL: string;
  APP_STORE_URL?: string;
  FALLBACK_IMAGE: string;
}

export async function fetchPreview(env: Env, kind: string, id: string, f: typeof fetch = fetch) {
  const res = await f(`${env.SUPABASE_URL}/rest/v1/rpc/share_preview`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_kind: kind, p_id: id }),
  });
  if (!res.ok) throw new Error(`share_preview ${res.status}`);
  const d = (await res.json()) as Preview | null;
  // RPC gizli / bulunamayan paylaşımda null ya da boş nesne döndürür.
  return d && typeof d === "object" && d.kind ? d : null;
}

/**
 * Uygulama bağlantısı doğrulama dosyaları (iOS Universal Links, Android App Links). Apple ve Google yönlendirme
 * izlemez: dosya mymomenta.app'in kendisinden, JSON olarak dönmeli. İçerik tek yerde (expo.app'teki public/.well-known).
 */
export const WELL_KNOWN = new Set(["/.well-known/apple-app-site-association", "/.well-known/assetlinks.json"]);

async function wellKnown(path: string, env: Env, f: typeof fetch): Promise<Response> {
  const res = await f(`${env.WEB_URL}${path}`);
  if (!res.ok) return new Response("Not found", { status: 404 });
  return new Response(await res.text(), {
    headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
  });
}

export async function handle(req: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  const url = new URL(req.url);
  if (WELL_KNOWN.has(url.pathname)) return wellKnown(url.pathname, env, f);
  const share = parseSharePath(url.pathname);
  if (!share || (req.method !== "GET" && req.method !== "HEAD")) {
    return Response.redirect(`${env.WEB_URL}${url.pathname}${url.search}`, 302);
  }
  const lang = pickLang(req.headers.get("accept-language"));
  const invite = url.searchParams.has("invite");
  const config = {
    webUrl: env.WEB_URL,
    siteUrl: env.SITE_URL,
    appStoreUrl: env.APP_STORE_URL || null,
    fallbackImage: env.FALLBACK_IMAGE,
  };

  let data: Preview | null = null;
  let status = 200;
  try {
    data = await fetchPreview(env, share.kind, share.id, f);
    if (!data) status = 404;
  } catch {
    status = 503;
  }
  const html = renderPage(share, data, { lang, invite, config });
  return new Response(req.method === "HEAD" ? null : html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Kısa önbellek: gizlenen / silinen paylaşım en geç 5 dakikada kaybolur.
      "cache-control": status === 200 ? "public, max-age=300" : "no-store",
      vary: "accept-language",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy":
        "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    },
  });
}

export default { fetch: (req: Request, env: Env) => handle(req, env) };
