// Podcastler: Apple'ın iTunes Search API'si (anahtar gerektirmez). Arama, bölüm listesi
// (doğrudan dinlenebilir ses linkleriyle) ve Türkiye'nin en popüler podcastleri.

import { dayTr } from "./dates.ts";
import { tooOften } from "./episodes.ts";
import { region } from "./i18n.ts";
import { nameMatchScore, titleMatchScore, wordOverlap } from "./text.ts";
import type { CatalogItem, DatedRelease } from "./tmdb.ts";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { cachedSearch, itunesSearch, noteItunesLimit } from "./itunes-gate.ts";
import { podcastGenres } from "./podcast-genres.ts";

/** Apple Podcasts mağazası: isteğin bölgesi (sarılmamış çağrılarda TR). */
const country = () => region().toLowerCase();
const TIMEOUT_MS = 6000;
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;
const cacheTerm = (q: string) => q.toLocaleLowerCase("tr").trim();

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await noteItunesLimit(res);
  if (!res.ok) throw new Error(`iTunes hatası: ${res.status}`);
  return (await res.json()) as T;
}

interface ItPodcast {
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  genres?: string[];
  genreIds?: string[];
  primaryGenreName?: string;
  trackCount?: number;
  releaseDate?: string;
  collectionViewUrl?: string;
}
interface ItEpisode {
  wrapperType: string;
  trackId: number;
  trackName: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  episodeUrl?: string;
  description?: string;
  shortDescription?: string;
}

export function podcastItem(p: ItPodcast): CatalogItem {
  // Türler id'den (mağaza dilinden bağımsız) Türkçe; bkz. podcast-genres.ts.
  const genres = podcastGenres(p.genreIds, p.genres);
  return {
    external_id: `podcast:${p.collectionId}`,
    type: "podcast",
    title: p.collectionName,
    original_title: p.artistName,
    // Son bölümün yılı anlamsız; başlangıç yılı RSS'ten ayrıca yazılır (podcastStartYear, podcast-years).
    year: null,
    poster_url: p.artworkUrl600 ?? p.artworkUrl100 ?? null,
    genres: genres.length ? genres : ["Podcast"],
    metadata: {
      itunes_id: p.collectionId,
      feed_url: p.feedUrl ?? null,
      apple_url: p.collectionViewUrl ?? null,
      episode_count: p.trackCount ?? null,
      last_episode_at: p.releaseDate ?? null,
    },
  };
}

export interface PodcastSearchItem {
  item: CatalogItem;
  score: number;
}

/** Podcast araması: iTunes alaka sırası + başlık/sunucu eşleşmesi; hiç eşleşmeyenler elenir. */
export async function searchPodcasts(db: SupabaseClient | null, query: string): Promise<PodcastSearchItem[]> {
  const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&country=${country()}&limit=10&term=${encodeURIComponent(query)}`;
  const results = await cachedSearch(db, `it_podcast:${country()}:${cacheTerm(query)}`, SEARCH_CACHE_MS, () =>
    itunesSearch<{ results: ItPodcast[] }>(db, url).then((r) => r.results),
  );
  return results
    .map((p, i) => {
      const match =
        titleMatchScore([p.collectionName], query) +
        nameMatchScore(p.artistName, query) +
        wordOverlap(p.collectionName, query);
      return {
        item: podcastItem(p),
        match,
        score: match + 1.5 - i * 0.25 + 0.3 * Math.log10((p.trackCount ?? 0) + 1),
      };
    })
    .filter((r) => r.match > 0)
    .slice(0, 4)
    .map(({ item, score }) => ({ item, score }));
}

export interface PodcastEpisode {
  id: number;
  title: string;
  date: string | null;
  durationSec: number | null;
  audioUrl: string | null;
  description: string | null;
}

export interface PodcastDetail {
  overview: string | null;
  genres: string[];
  posterUrl: string | null;
  episodeCount: number | null;
  /** Son bölümün yayın zamanı (bölüm listesi gelmese de bilinir). */
  lastEpisodeAt: string | null;
  episodes: PodcastEpisode[];
  appleUrl: string | null;
  host: string;
  title: string;
  /** İlk bölümün yılı (RSS'teki en eski bölüm); akış eksikse (yalnızca son bölümler) null. */
  startYear: number | null;
}

const stripHtml = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? stripHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g, "")) : null;
};

/** "01:02:03", "62:03" ya da saniye → saniye. */
function parseDuration(v: string | null): number | null {
  if (!v) return null;
  const parts = v.split(":").map(Number);
  if (parts.some(Number.isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0) || null;
}

/** RSS'ten bölümler (iTunes bölüm vermediğinde yedek). */
/**
 * Podcastin başlangıç yılı: RSS'teki en eski bölümün tarihi. Bazı akışlar yalnızca son bölümleri verir; akıştaki bölüm
 * sayısı Apple'ın bildirdiği toplamın %90'ından azsa yıl bilinmiyor sayılır (yanlış, geç bir yıl yazılmasın).
 */
export function podcastStartYear(xml: string, totalEpisodes: number | null, now = new Date()): number | null {
  const items = xml.split(/<item[\s>]/).slice(1);
  if (items.length === 0) return null;
  if (totalEpisodes && items.length < totalEpisodes * 0.9) return null;
  let oldest = Infinity;
  for (const item of items) {
    const raw = tag(item, "pubDate");
    const t = raw ? Date.parse(raw) : NaN;
    if (!Number.isNaN(t) && t < oldest) oldest = t;
  }
  if (!Number.isFinite(oldest)) return null;
  const year = new Date(oldest).getUTCFullYear();
  return year >= 1995 && year <= now.getUTCFullYear() ? year : null;
}

function episodesFromRss(xml: string): PodcastEpisode[] {
  return xml
    .split(/<item[\s>]/)
    .slice(1, 51)
    .map((item, i) => {
      const date = tag(item, "pubDate");
      const parsed = date ? Date.parse(date) : NaN;
      return {
        // RSS'te sayısal kimlik yok; listede benzersiz olması yeterli.
        id: i + 1,
        title: tag(item, "title") ?? "Bölüm",
        date: Number.isNaN(parsed) ? null : new Date(parsed).toISOString(),
        durationSec: parseDuration(tag(item, "itunes:duration")),
        audioUrl: item.match(/<enclosure[^>]*url="([^"]+)"/)?.[1]?.replace(/&amp;/g, "&") ?? null,
        description: (tag(item, "itunes:summary") ?? tag(item, "description"))?.slice(0, 400) ?? null,
      };
    });
}

/** Podcast bilgisi + en yeni 50 bölüm. Açıklama RSS'ten (iTunes vermiyor), alınamazsa ilk bölümden. */
export async function getPodcastDetail(id: number): Promise<PodcastDetail> {
  const { results } = await get<{ results: (ItPodcast & ItEpisode)[] }>(
    `https://itunes.apple.com/lookup?id=${id}&entity=podcastEpisode&limit=50&country=${country()}`,
  );
  const show = results.find((r) => r.wrapperType === "track") as ItPodcast | undefined;
  if (!show) throw new Error("Podcast bulunamadı");
  const episodes: PodcastEpisode[] = results
    .filter((r) => r.wrapperType === "podcastEpisode")
    .map((e) => ({
      id: e.trackId,
      title: e.trackName,
      date: e.releaseDate ?? null,
      durationSec: e.trackTimeMillis ? Math.round(e.trackTimeMillis / 1000) : null,
      audioUrl: e.episodeUrl ?? null,
      description: e.description ? stripHtml(e.description).slice(0, 400) : null,
    }));

  let overview: string | null = null;
  let startYear: number | null = null;
  if (show.feedUrl) {
    try {
      const res = await fetch(show.feedUrl, { signal: AbortSignal.timeout(5000) });
      const xml = await res.text();
      // iTunes bazen bölümleri vermiyor: o zaman RSS'teki bölümleri kullan.
      if (episodes.length === 0) episodes.push(...episodesFromRss(xml));
      startYear = podcastStartYear(xml, show.trackCount ?? null);
      const channel = xml.slice(0, 60_000).split(/<item[\s>]/)[0];
      const m =
        channel.match(/<itunes:summary>([\s\S]*?)<\/itunes:summary>/) ??
        channel.match(/<description>([\s\S]*?)<\/description>/);
      if (m) overview = stripHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g, "")).slice(0, 1200) || null;
    } catch {
      // RSS yavaş ya da kapalı olabilir; açıklamasız devam.
    }
  }

  const item = podcastItem(show);
  return {
    overview,
    genres: item.genres,
    posterUrl: item.poster_url,
    episodeCount: show.trackCount ?? null,
    lastEpisodeAt: show.releaseDate ?? null,
    episodes,
    appleUrl: show.collectionViewUrl ?? null,
    host: show.artistName,
    title: show.collectionName,
    startYear,
  };
}

/** Dinleme platformları: Apple Podcasts sayfası + diğerlerinde arama. */
export function podcastLinks(title: string, appleUrl: string | null) {
  const q = encodeURIComponent(title);
  return [
    ...(appleUrl ? [{ provider: "Apple Podcasts", url: appleUrl }] : []),
    { provider: "Spotify", url: `https://open.spotify.com/search/${q}/podcasts` },
    { provider: "YouTube Music", url: `https://music.youtube.com/search?q=${q}` },
  ];
}

/** Türkiye'de en popüler podcastler (Apple listesi). */
export async function topPodcastsTR(): Promise<CatalogItem[]> {
  return topPodcasts("TR");
}

/** Bölgede (ülkenin Apple Podcasts listesi) en popüler podcastler. */
export async function topPodcasts(region: string): Promise<CatalogItem[]> {
  const cc = /^[A-Z]{2}$/.test(region) ? region.toLowerCase() : "tr";
  const feed = await get<{ feed: { entry?: { id: { attributes: { "im:id": string } } }[] } }>(
    `https://itunes.apple.com/${cc}/rss/toppodcasts/limit=20/json`,
  );
  const ids = (feed.feed.entry ?? []).map((e) => e.id.attributes["im:id"]);
  if (ids.length === 0) return [];
  const { results } = await get<{ results: ItPodcast[] }>(
    `https://itunes.apple.com/lookup?id=${ids.join(",")}&country=${cc}`,
  );
  // Lookup sırası garanti değil: listedeki sıraya göre diz.
  const byId = new Map(results.map((r) => [String(r.collectionId), r]));
  return ids
    .map((id) => byId.get(id))
    .filter((p): p is ItPodcast => !!p)
    .map(podcastItem);
}

const PODCAST_EPISODES = 6;

/**
 * Türkiye'nin popüler podcastlerinden bu aralıkta (Türkiye günleriyle) yeni bölümü gelenler, günde en yenisi. Her gün
 * yayınlananlar (haber, radyo) alınmaz. Son bölümler tek istekte gelir.
 */
export async function podcastsOutBetween(from: string, to: string): Promise<DatedRelease[]> {
  const top = await topPodcasts("TR");
  if (top.length === 0) return [];
  const ids = top.map((p) => p.metadata.itunes_id).join(",");
  const { results } = await get<{ results: (ItEpisode & { collectionId?: number })[] }>(
    `https://itunes.apple.com/lookup?id=${ids}&country=tr&entity=podcastEpisode&limit=${PODCAST_EPISODES}`,
  );
  return top.flatMap((item) => {
    const episodes = results
      .filter((e) => e.wrapperType === "podcastEpisode" && e.collectionId === item.metadata.itunes_id && !!e.releaseDate)
      .sort((a, b) => b.releaseDate!.localeCompare(a.releaseDate!));
    if (tooOften(episodes.map((e) => e.releaseDate!))) return [];
    const byDay = new Map<string, DatedRelease>();
    for (const e of episodes) {
      const at = Date.parse(e.releaseDate!);
      if (Number.isNaN(at)) continue;
      const date = dayTr(at);
      if (date < from || date > to || byDay.has(date)) continue;
      byDay.set(date, { item, date, label: "new", detail: e.trackName?.slice(0, 120) });
    }
    return [...byDay.values()];
  });
}

// iTunes Search API dakikada ~20 istekle sınırlı: podcast eşleştirmesini yavaş tut.
let nextSlot = 0;
async function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 1500;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  return fn();
}

/** İçe aktarma: podcast adını (ve varsa yayıncıyı) iTunes'ta bul. */
export async function matchPodcast(name: string, publisher: string | null): Promise<CatalogItem | null> {
  const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&country=${country()}&limit=5&term=${encodeURIComponent(name)}`;
  const { results } = await throttled(() => get<{ results: ItPodcast[] }>(url));
  const hit =
    results.find(
      (p) =>
        titleMatchScore([p.collectionName], name) === 2 && (!publisher || nameMatchScore(p.artistName, publisher) > 0),
    ) ?? results.find((p) => titleMatchScore([p.collectionName], name) === 2);
  return hit ? podcastItem(hit) : null;
}

// ---------------------------------------------------------------------------
// Sesli kitaplar (Apple Books). Türkiye mağazasında sesli kitap yok: bölge mağazası boşsa ABD mağazası.

interface ItAudiobook {
  wrapperType: string;
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl100?: string;
  collectionViewUrl?: string;
  collectionPrice?: number;
  currency?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  previewUrl?: string;
  description?: string;
}

const AUDIOBOOK_GENRES_TR: Record<string, string> = {
  "Sci-Fi & Fantasy": "Bilim Kurgu",
  Fiction: "Kurgu",
  "Mysteries & Thrillers": "Gerilim",
  Biography: "Biyografi",
  "Biographies & Memoirs": "Biyografi",
  History: "Tarih",
  Romance: "Romantik",
  "Self-Development": "Kişisel Gelişim",
  Business: "İş",
  Science: "Bilim",
  "Kids & Young Adults": "Çocuk ve Genç",
  Comedy: "Komedi",
  "Religion & Spirituality": "Din ve Maneviyat",
  Nonfiction: "Kurgu Dışı",
  "Health, Mind & Body": "Sağlık",
  Classics: "Klasikler",
  "Arts & Entertainment": "Sanat",
};

/** Apple kapak bağlantısında boyutu büyüt (100x100 → 600x600). */
const bigArtwork = (u?: string) => (u ? u.replace(/\/\d+x\d+bb\./, "/600x600bb.") : null);

export function audiobookItem(a: ItAudiobook, store: string): CatalogItem {
  const date = a.releaseDate?.slice(0, 10) ?? null;
  return {
    external_id: `audiobook:${a.collectionId}`,
    type: "audiobook",
    title: a.collectionName,
    original_title: null,
    year: date ? Number(date.slice(0, 4)) : null,
    poster_url: bigArtwork(a.artworkUrl100),
    genres: a.primaryGenreName ? [AUDIOBOOK_GENRES_TR[a.primaryGenreName] ?? a.primaryGenreName] : [],
    metadata: {
      itunes_id: a.collectionId,
      itunes_store: store,
      authors: [a.artistName],
      apple_url: a.collectionViewUrl ?? null,
      preview_url: a.previewUrl ?? null,
      // Gelecek tarihliyse takvime "Çıkış" olarak girer.
      release_date: date,
      price: a.collectionPrice ?? null,
      currency: a.currency ?? null,
      overview: a.description ? stripHtml(a.description).slice(0, 1500) : null,
    },
  };
}

/** Sesli kitap mağazası: istek bölgesi, yoksa ABD. */
async function audiobookSearch(db: SupabaseClient | null, query: string, store: string, limit: number) {
  const url = `https://itunes.apple.com/search?media=audiobook&entity=audiobook&country=${store}&limit=${limit}&term=${encodeURIComponent(query)}`;
  const results = await cachedSearch(db, `it_audiobook:${store}:${cacheTerm(query)}`, SEARCH_CACHE_MS, () =>
    itunesSearch<{ results: ItAudiobook[] }>(db, url).then((r) => r.results),
  );
  return results.filter((r) => r.wrapperType === "audiobook");
}

/** Sesli kitap araması: başlık / yazar eşleşmesi olmayanlar elenir. */
export async function searchAudiobooks(db: SupabaseClient | null, query: string): Promise<PodcastSearchItem[]> {
  // Türkiye mağazası boş: oraya istek harcanmaz.
  let store = country() === "tr" ? "us" : country();
  let results = await audiobookSearch(db, query, store, 8);
  if (results.length === 0 && store !== "us") {
    store = "us";
    results = await audiobookSearch(db, query, store, 8);
  }
  // Aynı kitabın farklı baskıları (kısaltılmış / tam) aynı adla gelebilir: ad + yazar ilk kayıt.
  const seen = new Set<string>();
  return results
    .filter((a) => {
      const k = `${a.collectionName.toLowerCase()}|${a.artistName.toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((a, i) => {
      const match =
        titleMatchScore([a.collectionName], query) +
        nameMatchScore(a.artistName, query) +
        wordOverlap(a.collectionName, query);
      // Sesli kitap yan tür: kitaplardan biraz geride.
      return { item: audiobookItem(a, store), match, score: match + 1 - i * 0.25 };
    })
    .filter((r) => r.match > 0)
    .slice(0, 4)
    .map(({ item, score }) => ({ item, score }));
}

export interface AudiobookDetail {
  narrators: string[];
  durationMinutes: number | null;
  publisher: string | null;
  overview: string | null;
}

/** ISO 8601 süre ("PT21H2M4S") → dakika. */
export function isoDurationMinutes(v: string | null | undefined): number | null {
  const m = v?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!m) return null;
  const min =
    Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Math.round(Number(m[4] ?? 0) / 60);
  return min || null;
}

/**
 * Okuyan kişi, süre ve yayıncı: iTunes API'si vermiyor; Apple Books sayfasındaki schema.org verisinden
 * (readBy, duration, provider). Sayfa değişirse alanlar boş kalır.
 */
export async function getAudiobookDetail(appleUrl: string): Promise<AudiobookDetail> {
  const url = new URL(appleUrl);
  if (url.hostname !== "books.apple.com") throw new Error("Beklenmeyen Apple Books adresi");
  url.search = "";
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await noteItunesLimit(res);
  if (!res.ok) throw new Error(`Apple Books hatası: ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script[^>]*name="schema:audiobook"[^>]*>([\s\S]*?)<\/script>/);
  const ld = m ? (JSON.parse(m[1]) as Record<string, unknown>) : {};
  const names = (v: unknown) =>
    (Array.isArray(v) ? v : typeof v === "string" ? v.split(/,| & /) : [])
      .map((s) => (typeof s === "string" ? s : String((s as { name?: string }).name ?? "")).trim())
      .filter(Boolean);
  return {
    narrators: names(ld.readBy).slice(0, 4),
    durationMinutes: isoDurationMinutes(typeof ld.duration === "string" ? ld.duration : null),
    publisher: typeof ld.provider === "string" ? ld.provider : null,
    overview:
      typeof ld.description === "string" ? stripHtml(ld.description.replace(/&lt;/g, "<").replace(/&gt;/g, ">")) : null,
  };
}

/** Dinleme / satın alma: Apple Books + diğer sesli kitap mağazalarında arama. */
export function audiobookLinks(title: string, author: string | null, appleUrl: string | null) {
  const q = encodeURIComponent([title, author].filter(Boolean).join(" "));
  return [
    ...(appleUrl ? [{ provider: "Apple Books", url: appleUrl }] : []),
    { provider: "Storytel", url: `https://www.storytel.com/tr/search?query=${q}` },
    { provider: "Audible", url: `https://www.audible.com/search?keywords=${q}` },
    { provider: "Spotify", url: `https://open.spotify.com/search/${q}/audiobooks` },
  ];
}
