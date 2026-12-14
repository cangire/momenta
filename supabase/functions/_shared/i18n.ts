// İki dilli sunucu mesajları. İstemci her istekte `Accept-Language: tr|en` gönderir (apps/mobile/src/lib/supabase.ts).
// Deno.serve(withLang(async (req) => …)) ile sarılan istek boyunca L("Türkçe", "English") seçili dili döndürür;
// yardımcı fonksiyonlara req taşımaya gerek kalmaz (AsyncLocalStorage, eşzamanlı isteklerde güvenli).

import { AsyncLocalStorage } from "node:async_hooks";

import { withErrors } from "./sentry.ts";

export type Lang = "tr" | "en";

const store = new AsyncLocalStorage<{ lang: Lang; region: string }>();

export function langOf(req: Request): Lang {
  return (req.headers.get("Accept-Language") ?? "").trim().toLowerCase().startsWith("en") ? "en" : "tr";
}

/** İstemcinin bölgesi (X-Region: TR, US, DE…); yoksa dile göre (tr → TR, en → US). */
export function regionOf(req: Request, l: Lang): string {
  const r = (req.headers.get("X-Region") ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(r) ? r : l === "en" ? "US" : "TR";
}

/** Her fonksiyonun sarmalayıcısı: istek dili / bölgesi + sunucu hata takibi (_shared/sentry.ts). */
export function withLang(handler: (req: Request) => Response | Promise<Response>) {
  return withErrors((req: Request) => {
    const l = langOf(req);
    return store.run({ lang: l, region: regionOf(req, l) }, () => handler(req));
  });
}

/** Geçerli isteğin dili (sarılmamış çağrılarda Türkçe). */
export function lang(): Lang {
  return store.getStore()?.lang ?? "tr";
}

/** Geçerli isteğin bölgesi (sarılmamış çağrılarda TR). */
export function region(): string {
  return store.getStore()?.region ?? "TR";
}

/** TMDB dil parametresi (başlık, özet, poster dili). */
export function tmdbLanguage(): string {
  return lang() === "en" ? "en-US" : "tr-TR";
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
    const { data } = await db
      .from("profiles")
      .select("id, locale")
      .in("id", ids.slice(i, i + 500));
    for (const p of data ?? []) out.set(p.id, p.locale === "en" ? "en" : "tr");
  }
  return out;
}

/** Belirli dilde metin (bildirim üretirken alıcının diliyle). */
export function pick(l: Lang, tr: string, en: string): string {
  return l === "en" ? en : tr;
}

/**
 * Katalog kaydının istek diline göre adı, kapağı ve açıklaması. İngilizce istekte metadata.en katmanı (TMDB İngilizce
 * isteği ya da gece işi media-en-fill yazar), yoksa kayıtlı Türkçe değer. Veritabanındaki loc_title / loc_poster ile
 * aynı kural; yönetici istemcisiyle okunan kayıtlar için (Accept-Language başlığı veritabanına gitmez).
 */
export function localMedia(m: { title: string; poster_url: string | null; metadata: Record<string, unknown> | null }): {
  title: string;
  posterUrl: string | null;
  overview: string | null;
} {
  const meta = m.metadata ?? {};
  const en = lang() === "en" && meta.en && typeof meta.en === "object" ? (meta.en as Record<string, unknown>) : {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    // Kitaplarda kayıtlı ad Türkçe baskının adı olabilir: İngilizce katman yoksa eser adı (metadata.work_title).
    title: str(en.title) ?? (lang() === "en" ? str(meta.work_title) : null) ?? m.title,
    posterUrl: str(en.poster_url) ?? m.poster_url,
    overview: str(en.overview) ?? str(meta.overview),
  };
}
