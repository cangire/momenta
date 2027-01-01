// Makale köşesi: seçilmiş bilim, popüler bilim ve sol çizgideki uzun okuma yayınlarının RSS / Atom akışları.
// Akademik veri tabanı (OpenAlex) yerine okunası güncel yazılar; her yazı uygulamada "makale" olarak açılır, "Oku"
// düğmesi yayının kendi sayfasına götürür. Bağımlılık yok: XML, düzenli ifadelerle okunur.

import { pageCredit, pageImage } from "./feed-images.ts";
import { mixCorner } from "./feed-mix.ts";
import type { CatalogItem } from "./tmdb.ts";

export interface FeedSource {
  id: string;
  name: string;
  url: string;
  /** Yazının türü (filtre / rozet): Bilim, Fikir, Siyaset… */
  topic: string;
  lang: "tr" | "en";
  /** Yazının konusu akıştaki kategorilerinden (yoksa `topic`). */
  topicFor?: (categories: string[]) => string;
  /** false: akıştaki görsel gösterilmez (izin yalnızca metin alıntısını kapsıyorsa; yedek kapak çıkar). */
  images?: boolean;
  /** Görsel yalnızca yazının sayfasındaki nottan hakkı anlaşılırsa gösterilir (feed-images.ts), kaynağıyla. */
  checkImages?: boolean;
  /** Akışında görsel yok: kapak yazının sayfasından alınır (izni kapağı kapsayan yayın). */
  coverFromPage?: boolean;
  /** Özetin en fazla uzunluğu (varsayılan 600; izin "kısmen alıntı" ise daha kısa). */
  summaryMax?: number;
  /** Bu kategorideki yazılar alınmaz (ör. başka yayından çeviri: izin o yazıyı kapsamaz). */
  skipCategory?: string;
  /** Seyrek yayımlayanlarda bundan eski yazılar alınmaz (köşe "güncel yazılar"). */
  maxAgeDays?: number;
}

/** Perspektif: kategorisinde "Siyaset" ya da "Jeopolitik" olan yazılar Siyaset, diğerleri Fikir. */
export const perspektifTopic = (categories: string[]) =>
  categories.some((c) => /^(siyaset|jeopolitik)$/.test(c.toLocaleLowerCase("tr"))) ? "Siyaset" : "Fikir";

/** Fikir Turu ve Daktilo1984: konu, yazının kategorilerinden (ilk eşleşen); hiçbiri yoksa Fikir. */
export function essayTopic(categories: string[]): string {
  const c = categories.map((x) => x.toLocaleLowerCase("tr"));
  if (c.some((x) => /^(siyaset|dünya|jeo-?politika)$/.test(x))) return "Siyaset";
  if (c.some((x) => x.startsWith("bilim"))) return "Bilim";
  if (c.includes("toplum")) return "Toplum";
  return "Fikir";
}

export const FEED_SOURCES: FeedSource[] = [
  { id: "evrimagaci", name: "Evrim Ağacı", url: "https://evrimagaci.org/rss.xml", topic: "Bilim", lang: "tr" },
  // Lisans: CC BY-NC 4.0 (gayri ticari), özet kısa alıntı. Görsel izni kısmi (2026-12-29): stok ve özel izinli görseller
  // hariç; kaynağı yazının sayfasından okunur, belirsizse gösterilmez.
  // Bkz. docs/third-party-terms.md → Okuma köşesi.
  {
    id: "sarkac",
    name: "Sarkaç",
    url: "https://sarkac.org/feed/",
    topic: "Bilim",
    lang: "tr",
    checkImages: true,
    summaryMax: 300,
  },
  { id: "bianet", name: "bianet", url: "https://bianet.org/rss/bianet", topic: "Toplum", lang: "tr" },
  // İzin: "Kaynak gösterilmesi ve link verilmesi kaydıyla kısmen alıntı yapılabilir" (görseller izinde geçmiyor:
  // görselsiz). Bkz. docs/third-party-terms.md → Okuma köşesi.
  {
    id: "perspektif",
    name: "Perspektif",
    url: "https://perspektif.online/feed",
    topic: "Fikir",
    lang: "tr",
    topicFor: perspektifTopic,
    images: false,
    // Akışta yazının tamamı var; izin kısmi alıntı olduğu için özet kısa.
    summaryMax: 300,
  },
  // İzin: "Sitemize link vererek ve kaynak göstererek içeriklerimizden kısmen alıntı yapılabilir." Görselsiz, kısa özet.
  {
    id: "fikirturu",
    name: "Fikir Turu",
    url: "https://fikirturu.com/feed/",
    topic: "Fikir",
    lang: "tr",
    topicFor: essayTopic,
    images: false,
    summaryMax: 300,
  },
  // Yayın ilkeleri: başka yerde, yazının bir kısmı alıntılanıp siteye bağlantı verilerek yayımlanabilir. Project
  // Syndicate çevirilerinin hakkı Daktilo1984'te değil: alınmaz.
  {
    id: "daktilo1984",
    name: "Daktilo1984",
    url: "https://daktilo1984.com/feed/",
    topic: "Fikir",
    lang: "tr",
    topicFor: essayTopic,
    images: false,
    summaryMax: 300,
    skipCategory: "PROJECT SYNDICATE",
  },
  // Yazılı izin (2026-12-30): başlık, kısa özet ve kapak görseli; yazının tamamı için kendi sitelerine bağlantı.
  {
    id: "matematiksel",
    name: "Matematiksel",
    url: "https://www.matematiksel.org/feed/",
    topic: "Bilim",
    lang: "tr",
    coverFromPage: true,
    summaryMax: 300,
  },
  // Yazılı izin (2026-12-29). Akışta kapak yok, yalnızca yazının içindeki görseller var (çoğu yazı çeviri): görselsiz.
  {
    id: "sosyalbilimler",
    name: "sosyalbilimler.org",
    url: "https://www.sosyalbilimler.org/feed/",
    topic: "Fikir",
    lang: "tr",
    images: false,
    summaryMax: 300,
    maxAgeDays: 120,
  },
  { id: "quanta", name: "Quanta Magazine", url: "https://www.quantamagazine.org/feed/", topic: "Bilim", lang: "en" },
  { id: "aeon", name: "Aeon", url: "https://aeon.co/feed.rss", topic: "Fikir", lang: "en" },
  { id: "nautilus", name: "Nautilus", url: "https://nautil.us/feed/", topic: "Bilim", lang: "en" },
  {
    id: "conversation",
    name: "The Conversation",
    url: "https://theconversation.com/global/articles.atom",
    topic: "Bilim",
    lang: "en",
  },
  {
    id: "sciam",
    name: "Scientific American",
    url: "https://www.scientificamerican.com/platform/syndication/rss/",
    topic: "Bilim",
    lang: "en",
  },
  { id: "jacobin", name: "Jacobin", url: "https://jacobin.com/feed/", topic: "Siyaset", lang: "en" },
];

export interface FeedItem {
  title: string;
  url: string;
  published: string | null;
  summary: string;
  image: string | null;
  categories: string[];
  author: string | null;
}

// Sık kullanılan adlandırılmış HTML varlıkları (akışlarda çoğu zaman iki kez kodlanmış geliyor: "&amp;mdash;").
const NAMED: Record<string, string> = {
  mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", laquo: "«", raquo: "»",
  eacute: "é", uuml: "ü", ouml: "ö", ccedil: "ç", iacute: "í", aacute: "á", ntilde: "ñ", middot: "·", deg: "°",
};

const decodeOnce = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&([a-z]+);/gi, (m, n: string) => NAMED[n.toLowerCase()] ?? m)
    .replace(/&amp;/g, "&");

/** İki kez kodlanmış varlıklar için iki tur. */
const decode = (s: string) => decodeOnce(decodeOnce(s));

const stripTags = (s: string) =>
  decode(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(block);
  return m ? m[1] : null;
}

function attr(block: string, name: string, attribute: string): string | null {
  const m = new RegExp(`<${name}\\b[^>]*\\b${attribute}=["']([^"']+)["']`, "i").exec(block);
  return m ? decode(m[1]) : null;
}

/** RSS 2.0 ve Atom: başlık, bağlantı, tarih, özet, görsel, kategoriler. */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const items: FeedItem[] = [];
  for (const b of blocks) {
    const title = stripTags(tag(b, "title") ?? "");
    const link =
      stripTags(tag(b, "link") ?? "") ||
      attr(b, "link", "href") ||
      stripTags(tag(b, "guid") ?? "");
    if (!title || !/^https?:\/\//.test(link)) continue;
    const rawBody = tag(b, "content:encoded") ?? tag(b, "content") ?? tag(b, "description") ?? tag(b, "summary") ?? "";
    const body = decode(rawBody);
    const image =
      attr(b, "media:content", "url") ||
      attr(b, "media:thumbnail", "url") ||
      (/<enclosure\b[^>]*type=["']image/i.test(b) ? attr(b, "enclosure", "url") : null) ||
      (/<img\b[^>]*src=["']([^"']+)["']/i.exec(body)?.[1] ?? null);
    const published = stripTags(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? "") || null;
    const categories = [...b.matchAll(/<category\b[^>]*?(?:term=["']([^"']+)["'][^>]*\/?>|>([\s\S]*?)<\/category>)/gi)]
      .map((m) => stripTags(m[1] ?? m[2] ?? ""))
      .filter(Boolean)
      .slice(0, 4);
    items.push({
      title,
      url: link.split("#")[0],
      published: published && !Number.isNaN(Date.parse(published)) ? new Date(published).toISOString() : null,
      summary: stripTags(rawBody).slice(0, 600),
      image: image && /^https:\/\//.test(image) ? image : null,
      categories,
      author: stripTags(tag(b, "dc:creator") ?? "") || null,
    });
  }
  return items;
}

/** URL'den kısa, kararlı kimlik (kataloğa yazmak için). */
async function urlId(url: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(url));
  return [...new Uint8Array(buf)]
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function feedToItem(src: FeedSource, f: FeedItem): Promise<CatalogItem> {
  const credit = src.checkImages && f.image ? await pageCredit(f.url, f.image, f.author) : null;
  const image = f.image ?? (src.coverFromPage ? await pageImage(f.url) : null);
  const hideImage = src.images === false || (src.checkImages && !credit);
  const summary = src.summaryMax && f.summary.length > src.summaryMax
    ? `${f.summary.slice(0, src.summaryMax).trimEnd()}…`
    : f.summary;
  return {
    external_id: `feed:${await urlId(f.url)}`,
    type: "article",
    title: f.title,
    original_title: src.name, // ikinci satırda yayın
    year: f.published ? new Date(f.published).getFullYear() : null,
    poster_url: hideImage ? null : image,
    genres: [src.topicFor ? src.topicFor(f.categories) : src.topic],
    metadata: {
      feed_source: src.id,
      venue: src.name,
      article_url: f.url,
      overview: credit ? `${summary}\n\nGörsel: ${credit}` : summary,
      published_at: f.published,
      language: src.lang,
      authors: [],
    },
  };
}

async function loadSource(src: FeedSource): Promise<FeedItem[]> {
  const res = await fetch(src.url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; Momenta/1.0)", Accept: "application/rss+xml, application/xml" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`${src.id}: ${res.status}`);
  const oldest = src.maxAgeDays ? new Date(Date.now() - src.maxAgeDays * 86_400_000).toISOString() : null;
  return parseFeed(await res.text()).filter(
    (f) =>
      (!src.skipCategory || !f.categories.includes(src.skipCategory)) &&
      (!oldest || (f.published ?? "") >= oldest),
  );
}

/**
 * Yayın şeritlerini birleştirir: yayınlar sırayla (aynı yayın art arda gelmesin). `firstLang` verilirse o dildeki
 * yayınların yazıları önce, diğer dildekiler sonra (Türkçe kullanıcıya önce Türkçe kaynaklar).
 */
export function mergeLanes<T>(lanes: { lang: "tr" | "en"; items: T[] }[], firstLang?: "tr" | "en"): T[] {
  const roundRobin = (ls: T[][]) => {
    const copy = ls.map((l) => [...l]);
    const out: T[] = [];
    while (copy.some((l) => l.length)) for (const l of copy) if (l.length) out.push(l.shift()!);
    return out;
  };
  if (!firstLang) return roundRobin(lanes.map((l) => l.items));
  return [
    ...roundRobin(lanes.filter((l) => l.lang === firstLang).map((l) => l.items)),
    ...roundRobin(lanes.filter((l) => l.lang !== firstLang).map((l) => l.items)),
  ];
}

/**
 * Makale köşesi: her kaynaktan son yazılar (en yeniler; yayın başına Türkçede en fazla `perTurkish`, diğerlerinde
 * `perSource`). Türkçe kullanıcıya önce Türkçe
 * yayınlar, sonra İngilizceler; yayınlar sırayla. Görseli olan yazılar öne.
 * Her konunun ilk yazılarında en az 3 yayın olsun diye konular yayınlara dağıtılır (feed-mix.ts).
 */
export async function feedCorner(perSource = 3, onlyLang?: "tr" | "en", perTurkish = 5): Promise<CatalogItem[]> {
  // İngilizce kullanıcıya yalnızca İngilizce yayınlar (Türkçe kullanıcıya ikisi karışık).
  const sources = onlyLang ? FEED_SOURCES.filter((s) => s.lang === onlyLang) : FEED_SOURCES;
  const settled = await Promise.allSettled(sources.map((s) => loadSource(s)));
  const lanes: { lang: "tr" | "en"; items: CatalogItem[] }[] = [];
  for (let i = 0; i < sources.length; i++) {
    const r = settled[i];
    if (r.status !== "fulfilled") {
      console.warn("Akış alınamadı:", r.reason);
      continue;
    }
    const picked = r.value
      .sort((a, b) => Number(!!b.image) - Number(!!a.image) || (b.published ?? "").localeCompare(a.published ?? ""))
      .slice(0, sources[i].lang === "tr" ? perTurkish : perSource);
    lanes.push({ lang: sources[i].lang, items: await Promise.all(picked.map((f) => feedToItem(sources[i], f))) });
  }
  const firstLang = onlyLang ? undefined : "tr";
  return mixCorner(mergeLanes(lanes, firstLang), firstLang);
}
