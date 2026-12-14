// İki dilli sunucu mesajları. İstemci her istekte `Accept-Language: tr|en` gönderir (apps/mobile/src/lib/supabase.ts).
// Deno.serve(withLang(async (req) => …)) ile sarılan istek boyunca L("Türkçe", "English") seçili dili döndürür;
// yardımcı fonksiyonlara req taşımaya gerek kalmaz (AsyncLocalStorage, eşzamanlı isteklerde güvenli).

import { AsyncLocalStorage } from "node:async_hooks";

import { withErrors } from "./sentry.ts";

export type Lang = "tr" | "en";

/**
 * İçerik adları (Ayarlar → İçerik adları; istemci X-Title-Mode başlığıyla gönderir):
 * - auto: bugünkü kural (filmler orijinal adıyla — Latin alfabesindeyse —, kitaplar arayüz dilindeki baskıyla).
 * - original: kitaplar da eser adıyla.
 * - local: filmler / diziler de arayüz dilindeki adıyla ("The Godfather" → "Baba").
 * Katalog kaydı değişmez; seçim yalnızca gösterimde uygulanır (veritabanında loc_title aynı kural).
 */
export type TitleMode = "auto" | "original" | "local";

const store = new AsyncLocalStorage<{ lang: Lang; region: string; titleMode: TitleMode }>();

export function titleModeOf(req: Request): TitleMode {
  const m = (req.headers.get("X-Title-Mode") ?? "").trim().toLowerCase();
  return m === "original" || m === "local" ? m : "auto";
}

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
    return store.run({ lang: l, region: regionOf(req, l), titleMode: titleModeOf(req) }, () => handler(req));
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

/** Geçerli isteğin içerik adı tercihi (sarılmamış çağrılarda auto). */
export function titleMode(): TitleMode {
  return store.getStore()?.titleMode ?? "auto";
}

const strOf = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/**
 * Tercihe göre gösterilecek ana ad. `autoTitle`: arayüz diline göre zaten seçilmiş ad (auto kuralı).
 * metadata: work_title (kitabın eser adı), orig_title (filmin Latin alfabesindeki orijinal adı), local_title
 * (Türkçe yerel ad), en.local_title / en.title (İngilizce).
 */
export function shownTitle(autoTitle: string, metadata: Record<string, unknown> | null): string {
  const mode = titleMode();
  if (mode === "auto") return autoTitle;
  const meta = metadata ?? {};
  if (mode === "original") return strOf(meta.work_title) ?? strOf(meta.orig_title) ?? autoTitle;
  if (lang() === "en") {
    const en = meta.en && typeof meta.en === "object" ? (meta.en as Record<string, unknown>) : {};
    return strOf(en.local_title) ?? strOf(en.title) ?? strOf(meta.work_title) ?? autoTitle;
  }
  return strOf(meta.local_title) ?? autoTitle;
}

/**
 * Listelerde ad + ikinci satır. Kitaplarda ikinci satır yazardır, değişmez; diğerlerinde ana ad değiştiyse ikinci
 * satırda auto kuralındaki ad gösterilir ("Baba" / "The Godfather").
 */
export function displayTitles(m: {
  type: string;
  title: string;
  original_title: string | null;
  metadata: Record<string, unknown> | null;
}): { title: string; originalTitle: string | null } {
  const title = shownTitle(m.title, m.metadata);
  if (m.type === "book" || title === m.title) return { title, originalTitle: m.original_title };
  return { title, originalTitle: m.title };
}

/**
 * Paylaşılan önbelleğe (home_cache) yazılan liste öğeleri için: seçimin ihtiyaç duyduğu ad bilgileri. Önbellekte ad
 * Otomatik haliyle durur; seçim yanıt verirken withTitles ile uygulanır (bir kullanıcının seçimi önbelleğe geçmez).
 */
export function titleNames(meta: Record<string, unknown> | null | undefined): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const en = meta.en && typeof meta.en === "object" ? (meta.en as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const k of ["work_title", "orig_title", "local_title"]) if (strOf(meta[k])) out[k] = meta[k];
  const enOut: Record<string, unknown> = {};
  for (const k of ["title", "local_title"]) if (strOf(en[k])) enOut[k] = en[k];
  if (Object.keys(enOut).length) out.en = enOut;
  return Object.keys(out).length ? out : undefined;
}

/** Önbellekten gelen liste öğesi: seçime göre ad ve ikinci satır; `names` yanıttan çıkarılır. */
export function withTitles<T extends { type: string; title: string; originalTitle?: string | null; names?: unknown }>(
  item: T,
): Omit<T, "names"> {
  const { names, ...rest } = item;
  const shown = displayTitles({
    type: item.type,
    title: item.title,
    original_title: item.originalTitle ?? null,
    metadata: (names as Record<string, unknown> | undefined) ?? null,
  });
  return { ...rest, ...shown };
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
    title: shownTitle(str(en.title) ?? (lang() === "en" ? str(meta.work_title) : null) ?? m.title, meta),
    posterUrl: str(en.poster_url) ?? m.poster_url,
    overview: str(en.overview) ?? str(meta.overview),
  };
}
