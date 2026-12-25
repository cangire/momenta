import { getLocale } from "@/lib/i18n";

/**
 * KLIPY GIF / çıkartma API'si. Klipy'nin entegrasyon şartları gereği istekler ve medya kullanıcının cihazından
 * doğrudan gider (sunucumuz aracılık etmez), medya adresleri olduğu gibi kullanılır (kopyalanmaz, değiştirilmez),
 * sonuçlar Klipy'nin verdiği sırayla gösterilir. Arama kutusunun yer tutucusu "Search KLIPY" olmalı.
 * Ayrıntılar: docs/third-party-terms.md.
 */
const KEY = process.env.EXPO_PUBLIC_KLIPY_KEY ?? "";
const BASE = "https://api.klipy.com/api/v1";

export const klipyAvailable = KEY.length > 0;
export const KLIPY_SEARCH_PLACEHOLDER = "Search KLIPY";

export type KlipyKind = "gifs" | "stickers";

/**
 * Arama kutusunun altındaki hazır konular. Klipy'nin kategorileri yalnızca İngilizce geldiği için adlar bizde
 * (`klipy.topics`), arama Klipy'nin kendi araması: sonuçlar onun sırasıyla, süzülmeden gösterilir.
 */
export const KLIPY_TOPICS = [
  { id: "hello", q: "hello" },
  { id: "lol", q: "lol" },
  { id: "love", q: "love" },
  { id: "thanks", q: "thank you" },
  { id: "excited", q: "excited" },
  { id: "shocked", q: "shocked" },
  { id: "sad", q: "sad" },
  { id: "angry", q: "angry" },
  { id: "applause", q: "applause" },
  { id: "movie", q: "movie" },
  { id: "anime", q: "anime" },
  { id: "gaming", q: "gaming" },
] as const;

interface KlipyFile {
  url: string;
  width: number;
  height: number;
  size?: number;
}
type KlipyFormats = Partial<Record<"gif" | "webp" | "jpg" | "mp4" | "webm", KlipyFile>>;

export interface KlipyItem {
  slug: string;
  title: string;
  /** Izgarada gösterilecek küçük hareketli dosya. */
  preview: KlipyFile;
  /** Paylaşılacak (meme / mesaj) büyük dosya. */
  full: KlipyFile;
}

interface RawItem {
  slug?: string;
  title?: string;
  type?: string;
  file?: Partial<Record<"hd" | "md" | "sm" | "xs", KlipyFormats>>;
}

function pick(f: KlipyFormats | undefined): KlipyFile | null {
  // Hareketli ve küçük: önce webp, yoksa gif.
  return f?.webp ?? f?.gif ?? null;
}

function toItem(r: RawItem): KlipyItem | null {
  if (!r.slug || !r.file) return null;
  const preview = pick(r.file.sm) ?? pick(r.file.md);
  const full = pick(r.file.md) ?? pick(r.file.hd) ?? preview;
  if (!preview || !full) return null;
  return { slug: r.slug, title: r.title ?? "", preview, full };
}

/** Klipy'nin istediği, kullanıcı başına sabit ama kişisel veri içermeyen kimlik (kullanıcı kimliğinin özeti). */
export function klipyCustomerId(userId: string): string {
  // cyrb53: geri çevrilemeyen, kararlı 53 bitlik özet.
  const str = `momenta:${userId}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

const country = () => (getLocale() === "en" ? "us" : "tr");

export interface KlipyPage {
  items: KlipyItem[];
  hasNext: boolean;
}

/** Klipy istek sınırı doldu (test anahtarında saatte 100 istek): "yoğun" mesajı gösterilir. */
export class KlipyBusyError extends Error {}

// Trend sonuçları cihazda kısa süre tutulur (aynı kişi ekranı tekrar açınca yeni istek gitmesin). Yalnızca API
// yanıtı; medya dosyaları kopyalanmaz.
const TRENDING_TTL = 10 * 60 * 1000;
const trendingCache = new Map<string, { at: number; page: KlipyPage }>();

/** Sohbette gönderilen GIF / çıkartma (mesajda saklanan). */
export interface ChatGif {
  kind: "gif" | "sticker";
  slug: string;
  url: string;
  width: number;
  height: number;
}

export const toChatGif = (kind: KlipyKind, item: KlipyItem): ChatGif => ({
  kind: kind === "stickers" ? "sticker" : "gif",
  slug: item.slug,
  url: item.full.url,
  width: item.full.width,
  height: item.full.height,
});

/** Trend (q boşsa) ya da arama sonuçları. */
export async function klipyList(
  kind: KlipyKind,
  opts: { q?: string; page: number; customerId: string; perPage?: number },
): Promise<KlipyPage> {
  if (!klipyAvailable) return { items: [], hasNext: false };
  const q = opts.q?.trim();
  const params = new URLSearchParams({
    page: String(opts.page),
    per_page: String(opts.perPage ?? 24),
    customer_id: opts.customerId,
    locale: country(),
    content_filter: "high",
  });
  if (q) params.set("q", q);
  const cacheKey = q ? null : `${kind}:${opts.page}:${country()}`;
  const hit = cacheKey ? trendingCache.get(cacheKey) : undefined;
  if (hit && Date.now() - hit.at < TRENDING_TTL) return hit.page;
  const res = await fetch(`${BASE}/${KEY}/${kind}/${q ? "search" : "trending"}?${params}`);
  if (res.status === 429) throw new KlipyBusyError("klipy busy");
  if (!res.ok) throw new Error(`klipy ${res.status}`);
  const json = (await res.json()) as { data?: { data?: RawItem[]; has_next?: boolean } };
  const items = (json.data?.data ?? []).map(toItem).filter((i): i is KlipyItem => !!i);
  const page = { items, hasNext: !!json.data?.has_next };
  if (cacheKey) trendingCache.set(cacheKey, { at: Date.now(), page });
  return page;
}

/** Kullanıcı bir GIF'i paylaşınca Klipy'ye bildirilir (kişiselleştirme / sayım; hata önemsiz). */
export function klipyShared(kind: KlipyKind, slug: string, customerId: string, q?: string) {
  if (!klipyAvailable) return;
  fetch(`${BASE}/${KEY}/${kind}/share/${encodeURIComponent(slug)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customer_id: customerId, q: q?.trim() ?? "" }),
  }).catch(() => {});
}

/** Memenin görseli Klipy'den mi (yazı şeridiyle gösterilir; sunucuda görsel indirilmez). */
export const isKlipyUrl = (url: string | null | undefined) => !!url && /^https:\/\/static\d*\.klipy\.com\//.test(url);
