// Kullanıcının bölgesine ve diline göre eklenenler: platformlar, oyun fiyatları, İngilizce katman. Her birinin kendi
// önbelleği var; alınamazsa sayfa onsuz açılır.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { lang, region } from "../_shared/i18n.ts";
import { itadEnabled, itadLookup, itadPricesForPage, type GamePrices } from "../_shared/itad.ts";
import { tmdbLocalized, tmdbProviders } from "../_shared/tmdb.ts";
import { providerRows, replaceAvailability } from "./availability.ts";
import { CACHE_MS, COUNTRY, type Media, type Meta, type MetaStore } from "./common.ts";

const PRICE_CACHE_MS = 6 * 60 * 60 * 1000;
const EN_CACHE_MS = 7 * 86400_000;

/**
 * Türkiye dışındaki kullanıcı: film / dizi platformları kendi bölgesinden (TMDB / JustWatch, 24 saat önbellek; ülke
 * başına ayrı satırlar, Türkiye önbelleği değişmez). Platformların okunacağı ülkeyi döner.
 */
export async function regionalProviders(db: SupabaseClient, media: Media, store: MetaStore): Promise<string> {
  const { meta } = store;
  const country = region();
  const type = meta.tmdb_type;
  if (country === COUNTRY || typeof meta.tmdb_id !== "number" || (type !== "movie" && type !== "tv")) return COUNTRY;
  const at = (meta.region_at ?? {}) as Record<string, string>;
  if (at[country] && Date.now() - Date.parse(at[country]) <= CACHE_MS) return country;
  try {
    const { providers, link } = await tmdbProviders(type, meta.tmdb_id, country);
    await replaceAvailability(db, media.id, country, providerRows(media.id, country, providers, link));
    store.meta = { ...meta, region_at: { ...at, [country]: new Date().toISOString() } };
    await store.save();
  } catch (e) {
    console.warn("Bölge platformları alınamadı", country, e);
  }
  return country;
}

/** Oyunun ITAD kimliği: kayıtlı olan, yoksa Steam appid'den ya da addan. */
async function itadIdOf(media: Media, meta: Meta): Promise<string | null> {
  if (typeof meta.itad_id === "string" && meta.itad_id) return meta.itad_id;
  return await itadLookup({
    appid: typeof meta.steam_appid === "number" ? meta.steam_appid : null,
    title: media.title,
  });
}

/**
 * Oyun: mağazalar arası fiyatlar (IsThereAnyDeal, 6 saat önbellek). Türkiye dışındaki kullanıcıya kendi bölgesinin
 * fiyatları (metadata.itad_regional[ülke]). `cachedOnly`: süresi geçmiş olsa da eldeki kullanılır.
 */
export async function gamePrices(media: Media, store: MetaStore, cachedOnly: boolean): Promise<GamePrices | null> {
  if (media.type !== "game" || !itadEnabled()) return null;
  const { meta } = store;
  const country = region();
  const home = country === COUNTRY;
  const regional = (meta.itad_regional ?? {}) as Record<string, { at: string; prices: GamePrices | null }>;
  const cached = home
    ? {
        at: typeof meta.itad_checked_at === "string" ? meta.itad_checked_at : null,
        prices: (meta.itad_prices as GamePrices | null) ?? null,
      }
    : regional[country];
  const fresh = !!cached?.at && Date.now() - Date.parse(cached.at) < PRICE_CACHE_MS;
  if (cached && (fresh || cachedOnly)) return cached.prices;

  let prices: GamePrices | null = null;
  try {
    const itadId = await itadIdOf(media, meta);
    if (itadId) prices = await itadPricesForPage(itadId, ...(home ? [] : [country]));
    const at = new Date().toISOString();
    store.meta = {
      ...meta,
      itad_id: itadId ?? "",
      ...(home
        ? { itad_prices: prices, itad_checked_at: at }
        : { itad_regional: { ...regional, [country]: { at, prices } } }),
    };
    await store.save();
  } catch (e) {
    console.warn("ITAD fiyatları alınamadı", country, e);
  }
  return prices;
}

/**
 * İngilizce kullanıcı: TMDB içeriklerinde ad, kapak, özet ve slogan İngilizce katmandan (metadata.en; yoksa ya da
 * eskiyse TMDB'den alınıp kaydedilir). Türkçe önbellek değişmez. Türkçe kullanıcıda null.
 */
export async function englishLayer(store: MetaStore): Promise<Meta | null> {
  const { meta } = store;
  if (lang() !== "en" || typeof meta.tmdb_id !== "number") return null;
  const cur = (meta.en ?? null) as Meta | null;
  const fresh = typeof cur?.fetched_at === "string" && Date.now() - Date.parse(cur.fetched_at) < EN_CACHE_MS;
  if (cur && fresh && "tagline" in cur) return cur;
  try {
    const en: Meta = {
      ...(cur ?? {}),
      ...(await tmdbLocalized(meta.tmdb_type as "movie" | "tv", meta.tmdb_id)),
      fetched_at: new Date().toISOString(),
    };
    store.meta = { ...meta, en };
    await store.save();
    return en;
  } catch (e) {
    console.warn("İngilizce katman alınamadı:", e);
    return cur;
  }
}
