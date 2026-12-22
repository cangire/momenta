// Cloudflare Worker: mymomenta.app/anket renk anketi. Giriş yok; sayfa iki soru sorar (gece ve gündüz modu), oy
// verince o anki sonuçları gösterir. Oylar kendi D1 veritabanında durur: Supabase'e ve uygulama verisine
// dokunmaz. Kişi bilgisi tutulmaz; tarayıcıda duran rastgele numara aynı kişinin oyunu ikinci kez
// saymak yerine değiştirmeye yarar.

import { renderPage } from "./page.ts";
import { parseVote, tally, type Vote } from "./votes.ts";

interface Statement {
  bind(...args: unknown[]): Statement;
}
export interface Env {
  DB: { prepare(sql: string): Statement; batch(list: Statement[]): Promise<{ results: unknown[] }[]> };
  LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });

const CREATE = "create table if not exists votes (voter text primary key, gece text, gunduz text, at integer)";
const SAVE = `insert into votes values (?, ?, ?, ?)
  on conflict (voter) do update set gece = excluded.gece, gunduz = excluded.gunduz, at = excluded.at`;
const COUNT = "select gece, gunduz, count(*) as n from votes group by gece, gunduz";

/** Varsa oyu yazar, güncel sonucu döndürür (tek işlemde). */
async function results(env: Env, vote?: Vote): Promise<Response> {
  const list = [env.DB.prepare(CREATE)];
  if (vote) list.push(env.DB.prepare(SAVE).bind(vote.voter, vote.gece, vote.gunduz, Date.now()));
  const out = await env.DB.batch([...list, env.DB.prepare(COUNT)]);
  return json(tally(out[out.length - 1].results as Parameters<typeof tally>[0]));
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, "");
  if (path === "/anket/sonuc" && req.method === "GET") return results(env);
  if (path === "/anket/oy" && req.method === "POST") {
    if (req.headers.get("origin") !== url.origin) return json({ error: "Geçersiz istek" }, 403);
    if (Number(req.headers.get("content-length") ?? 0) > 500) return json({ error: "Geçersiz oy" }, 400);
    const vote = parseVote(await req.json().catch(() => null));
    if (!vote) return json({ error: "Geçersiz oy" }, 400);
    const { success } = await env.LIMIT.limit({ key: req.headers.get("cf-connecting-ip") ?? "" });
    if (!success) return json({ error: "Çok fazla" }, 429);
    return results(env, vote);
  }
  if (path !== "/anket") return Response.redirect(`${url.origin}/anket`, 302);
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
  const nonce = crypto.randomUUID();
  return new Response(req.method === "HEAD" ? null : renderPage(nonce), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy": `default-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
}

export default { fetch: handle };
