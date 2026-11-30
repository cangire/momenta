// İki dilli sunucu mesajları. İstemci her istekte `Accept-Language: tr|en` gönderir (apps/mobile/src/lib/supabase.ts).
// Deno.serve(withLang(async (req) => …)) ile sarılan istek boyunca L("Türkçe", "English") seçili dili döndürür;
// yardımcı fonksiyonlara req taşımaya gerek kalmaz (AsyncLocalStorage, eşzamanlı isteklerde güvenli).

import { AsyncLocalStorage } from "node:async_hooks";

export type Lang = "tr" | "en";

const store = new AsyncLocalStorage<Lang>();

export function langOf(req: Request): Lang {
  return (req.headers.get("Accept-Language") ?? "").trim().toLowerCase().startsWith("en") ? "en" : "tr";
}

export function withLang(handler: (req: Request) => Response | Promise<Response>) {
  return (req: Request) => store.run(langOf(req), () => handler(req));
}

/** Geçerli isteğin dili (sarılmamış çağrılarda Türkçe). */
export function lang(): Lang {
  return store.getStore() ?? "tr";
}

/** Geçerli isteğin dilinde metin. */
export function L(tr: string, en: string): string {
  return lang() === "en" ? en : tr;
}

/** Bildirim alıcılarının dilleri (profiles.locale); bulunamayan Türkçe sayılır. */
// deno-lint-ignore no-explicit-any
export async function localesOf(db: any, userIds: string[]): Promise<Map<string, Lang>> {
  const out = new Map<string, Lang>();
  const ids = [...new Set(userIds)];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await db.from("profiles").select("id, locale").in("id", ids.slice(i, i + 500));
    for (const p of data ?? []) out.set(p.id, p.locale === "en" ? "en" : "tr");
  }
  return out;
}

/** Belirli dilde metin (bildirim üretirken alıcının diliyle). */
export function pick(l: Lang, tr: string, en: string): string {
  return l === "en" ? en : tr;
}
