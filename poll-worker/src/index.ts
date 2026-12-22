// Cloudflare Worker: mymomenta.app/anket renk anketi. Giriş yok; sayfa iki soru sorar (gece ve gündüz modu), oy
// verince o anki sonuçları gösterir. Oylar tek bir Durable Object'in kendi SQLite deposunda durur: Supabase'e ve
// uygulama verisine dokunmaz. Kişi bilgisi tutulmaz; tarayıcıda duran rastgele numara aynı kişinin oyunu ikinci kez
// saymak yerine değiştirmeye yarar.

import { renderPage } from "./page.ts";
import { createLimiter, parseVote, tally } from "./votes.ts";

interface Stub {
  fetch(req: Request): Promise<Response>;
}
export interface Env {
  POLL: { idFromName(name: string): unknown; get(id: unknown): Stub };
}
interface State {
  storage: { sql: { exec(q: string, ...args: unknown[]): { toArray(): Record<string, unknown>[] } } };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });

/** Mobil operatörlerde çok kişi aynı adresten çıkar: sınır yalnızca otomatik doldurmayı yavaşlatacak kadar. */
const MAX_PER_HOUR = 120;

export class Poll {
  #sql: State["storage"]["sql"];
  #allow = createLimiter(MAX_PER_HOUR);

  constructor(state: State) {
    this.#sql = state.storage.sql;
    this.#sql.exec("create table if not exists votes (voter text primary key, gece text, gunduz text, at integer)");
  }

  async fetch(req: Request): Promise<Response> {
    if (req.method === "POST") {
      const vote = parseVote(await req.json().catch(() => null));
      if (!vote) return json({ error: "Geçersiz oy" }, 400);
      if (!this.#allow(req.headers.get("cf-connecting-ip") ?? "", Date.now())) return json({ error: "Çok fazla" }, 429);
      this.#sql.exec(
        `insert into votes values (?, ?, ?, ?)
         on conflict (voter) do update set gece = excluded.gece, gunduz = excluded.gunduz, at = excluded.at`,
        vote.voter,
        vote.gece,
        vote.gunduz,
        Date.now(),
      );
    }
    const rows = this.#sql.exec("select gece, gunduz, count(*) as n from votes group by gece, gunduz").toArray();
    return json(tally(rows as Parameters<typeof tally>[0]));
  }
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, "");
  if (path === "/anket/sonuc" && req.method === "GET") return env.POLL.get(env.POLL.idFromName("renk")).fetch(req);
  if (path === "/anket/oy" && req.method === "POST") {
    if (req.headers.get("origin") !== url.origin) return json({ error: "Geçersiz istek" }, 403);
    if (Number(req.headers.get("content-length") ?? 0) > 500) return json({ error: "Geçersiz oy" }, 400);
    return env.POLL.get(env.POLL.idFromName("renk")).fetch(req);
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
