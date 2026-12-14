// Çizgi roman: arama, kapak, özet ve satın alma bağlantısı Apple Books'tan (iTunes Search API, anahtarsız; kapaklar
// mağaza bağlantısıyla gösterilir); seri künyesi (yayınevi, sayı sayısı, yazar / çizer, karakterler, çıkış tarihleri)
// Grand Comics Database'den (comics.org, CC BY-SA 4.0, anahtarsız). GCD'nin kapak taramaları lisansa dahil değil:
// kullanılmaz.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { CatalogItem } from "./tmdb.ts";
import { titleMatchScore } from "./text.ts";
import { providerAlert } from "./provider-alert.ts";

const TIMEOUT_MS = 8000;
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;
const UA = "Momenta/1.0 (https://cangires-team-momenta.expo.app)";
const COMICS_GENRE = "Comics & Graphic Novels";

// ---------- Apple Books ----------

export interface AppleComic {
  trackId: number;
  trackName: string;
  artistName?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
  releaseDate?: string;
  description?: string;
  genres?: string[];
}

const bigArtwork = (u?: string) => (u ? u.replace(/\/\d+x\d+bb\./, "/600x600bb.") : null);

export const stripHtml = (s: string) =>
  s
    .replace(/<\/(p|h\d|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/**
 * Apple Books başlığından seri adı ve başlangıç yılı; baskılar (Deluxe Edition, Book One, Compendium, Vol. 3…) ana
 * seride toplanır: "Batman (2011-2016) #9" → Batman, 2011 · "Saga, Vol. 3" / "Saga: Compendium One" → Saga ·
 * "Watchmen (2019 Edition)" → Watchmen · "Batman: Year One" → kendisi.
 * `first`: serinin ilk sayısı / cildi mi (kapak için tercih edilir).
 */
export function parseSeries(title: string): { name: string; year: number | null; first: boolean } {
  let t = title.trim().replace(/\s*\([^)]*\b(?:edition|version|direct market)\b[^)]*\)/gi, "");
  let year: number | null = null;
  let first = true;
  const ranged = t.match(/\s*\((\d{4})-(?:\d{4})?\)/);
  if (ranged) {
    year = Number(ranged[1]);
    t = t.replace(ranged[0], "");
  }
  const issue = t.match(/\s+#\s*([\w.]+)/);
  if (issue) {
    first = issue[1] === "1";
    t = t.slice(0, issue.index);
  }
  const vol = t.match(/[,:]?\s+(?:vol(?:ume)?\.?|book|compendium|omnibus)\s*(\w+)?\b.*$/i);
  if (vol && vol.index! > 0) {
    first = first && (!vol[1] || /^(1|one)$/i.test(vol[1]));
    t = t.slice(0, vol.index);
  }
  const edition = t.match(/[,:]?\s+(?:the\s+)?(?:[\w']+\s+){0,3}edition\b.*$/i);
  if (edition && edition.index! > 0) {
    first = false;
    t = t.slice(0, edition.index);
  }
  t = t.replace(/\s+(?:SE|SC|HC|TPB)$/, "").replace(/[\s,:-]+$/, "").trim();
  return { name: t || title.trim(), year, first };
}

const seriesKey = (name: string) => name.toLocaleLowerCase("en").replace(/^the\s+/, "").replace(/\s+/g, " ").trim();

async function appleGet(url: string): Promise<AppleComic[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("itunes", res);
  if (!res.ok) throw new Error(`iTunes hatası: ${res.status}`);
  const { results } = (await res.json()) as { results: AppleComic[] };
  return results.filter((r) => r.genres?.includes(COMICS_GENRE));
}

/** Çizgi roman mağazası ABD: Türkiye mağazasında çizgi roman neredeyse yok. */
const appleSearch = (query: string) =>
  appleGet(
    `https://itunes.apple.com/search?media=ebook&entity=ebook&country=us&limit=50&term=${encodeURIComponent(query)}`,
  );

export interface ComicSeries {
  name: string;
  year: number | null;
  /** Kapak ve bağlantı için temsilci kayıt (ilk sayı / cilt varsa o). */
  rep: AppleComic;
  /** Apple'daki en eski çıkış yılı (seri yılı başlıkta yoksa yedek). */
  firstYear: number | null;
  authors: string[];
}

/** Apple sonuçlarını seriye topla; sıra Apple'ın alaka sırası. */
export function groupSeries(results: AppleComic[]): ComicSeries[] {
  const map = new Map<string, ComicSeries & { repFirst: boolean }>();
  for (const r of results) {
    const p = parseSeries(r.trackName);
    const key = seriesKey(p.name);
    const y = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null;
    const cur = map.get(key);
    if (!cur) {
      map.set(key, {
        name: p.name,
        year: p.year,
        rep: r,
        repFirst: p.first,
        firstYear: y,
        authors: r.artistName ? splitAuthors(r.artistName) : [],
      });
      continue;
    }
    if (p.year && !cur.year) cur.year = p.year;
    if (p.first && !cur.repFirst) {
      cur.rep = r;
      cur.repFirst = true;
    }
    if (y && (!cur.firstYear || y < cur.firstYear)) cur.firstYear = y;
  }
  return [...map.values()].map(({ repFirst: _, ...s }) => s);
}

const splitAuthors = (s: string) =>
  s
    .split(/\s*(?:,|&)\s*/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 4);

const slug = (s: string) =>
  seriesKey(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function comicItem(s: ComicSeries): CatalogItem {
  const year = s.year ?? s.firstYear;
  return {
    external_id: `comic:${slug(s.name)}:${year ?? ""}`,
    type: "comic",
    title: s.name,
    original_title: null,
    year,
    poster_url: bigArtwork(s.rep.artworkUrl100),
    genres: [],
    metadata: {
      apple_book_id: s.rep.trackId,
      apple_url: s.rep.trackViewUrl ?? null,
      series_year: s.year,
      authors: s.authors,
      overview: s.rep.description ? stripHtml(s.rep.description).slice(0, 3000) : null,
    },
  };
}

export interface ComicSearchItem {
  item: CatalogItem;
  score: number;
}

/** Çizgi roman serisi araması (Apple Books, 24 saat önbellekli). */
export async function searchComics(db: SupabaseClient, query: string): Promise<ComicSearchItem[]> {
  const key = `comic_search:${query.toLocaleLowerCase("en").trim()}`.slice(0, 200);
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", key).maybeSingle();
  let results: AppleComic[];
  if (hit && Date.now() - Date.parse(hit.updated_at) < SEARCH_CACHE_MS) {
    results = (hit.payload as { results: AppleComic[] }).results;
  } else {
    results = await appleSearch(query);
    await db.from("home_cache").upsert({ key, payload: { results }, updated_at: new Date().toISOString() });
  }
  return groupSeries(results)
    .map((s, i) => {
      const match = titleMatchScore([s.name], query);
      // Yan tür: biraz geride.
      return { item: comicItem(s), match, score: match - i * 0.1 - 0.3 };
    })
    .filter((r) => r.match > 0 && r.item.poster_url)
    .slice(0, 5)
    .map(({ item, score }) => ({ item, score }));
}

/** Eski (Comic Vine) kayıtlar için: başlıktan Apple Books serisi. */
export async function findAppleSeries(title: string, year: number | null): Promise<ComicSeries | null> {
  const groups = groupSeries(await appleSearch(title));
  const want = seriesKey(title);
  const same = groups.filter((g) => seriesKey(g.name) === want);
  return same.find((g) => year && (g.year ?? g.firstYear) === year) ?? same[0] ?? null;
}

// ---------- Grand Comics Database ----------

const GCD = "https://www.comics.org/api";

/**
 * GCD API anonim istemciye saatte 30 istek veriyor; ücretsiz GCD hesabıyla (HTTP Basic) günde 4000.
 * Hesap `GCD_USERNAME` / `GCD_PASSWORD` secret'larında; yoksa anonim denenir, sınır aşılınca künye boş kalır.
 */
function gcdAuth(): Record<string, string> {
  const u = Deno.env.get("GCD_USERNAME");
  const p = Deno.env.get("GCD_PASSWORD");
  return u && p ? { Authorization: `Basic ${btoa(`${u}:${p}`)}` } : {};
}

async function gcd<T>(pathOrUrl: string): Promise<T> {
  const url = new URL(pathOrUrl.startsWith("http") ? pathOrUrl : `${GCD}${pathOrUrl}`);
  if (url.hostname !== "www.comics.org") throw new Error("Beklenmeyen GCD adresi");
  url.searchParams.set("format", "json");
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...gcdAuth() }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("gcd", res);
  if (!res.ok) throw new Error(`GCD hatası: ${res.status}`);
  return (await res.json()) as T;
}

export interface GcdSeries {
  api_url: string;
  name: string;
  country: string;
  language: string;
  active_issues: string[];
  year_began: number | null;
  year_ended: number | null;
  publishing_format: string;
  publisher: string | null;
}

interface Page<T> {
  count: number;
  next: string | null;
  results: T[];
}

export const gcdSeriesId = (s: GcdSeries) => Number(s.api_url.match(/\/series\/(\d+)\//)?.[1] ?? NaN);

/** Aynı ad (baştaki "The" yok sayılır), İngilizce; ABD baskısı ve çok sayılı olan önce. */
export function pickSeries(results: GcdSeries[], name: string): GcdSeries | null {
  const want = seriesKey(name);
  const same = results.filter((s) => seriesKey(s.name) === want && s.language === "en");
  same.sort(
    (a, b) =>
      Number(b.country === "us") - Number(a.country === "us") || b.active_issues.length - a.active_issues.length,
  );
  return same[0] ?? null;
}

/** GCD ad araması için sorgu: "/" öncesi (en az 3 harf), yoksa adın kendisi. */
export function gcdQuery(name: string): string {
  const head = name.split("/")[0].trim();
  return head.length >= 3 ? head : name.replace(/\//g, " ").trim();
}

/** Bulunamadı (404) boş sonuç sayılır; diğer hatalar yukarı çıkar. */
const empty = (e: unknown): Page<GcdSeries> => {
  if (String(e).includes("GCD hatası: 404")) return { count: 0, next: null, results: [] };
  throw e;
};

/** Kimliği bilinen seri (bir istek). */
export const getGcdSeries = (id: number) => gcd<GcdSeries>(`/series/${id}/`);

/** GCD'de seri: ad + başlangıç yılıyla (GCD'nin ad araması sırasız; yıl olmadan güvenilir değil). */
export async function findGcdSeries(name: string, years: (number | null)[]): Promise<GcdSeries | null> {
  // Adres içinde "/" çalışmıyor (GCD 404): "/" öncesiyle ara, tam adla eşleştir.
  const q = encodeURIComponent(gcdQuery(name));
  const tried = new Set<number>();
  for (const y of years) {
    if (!y || tried.has(y)) continue;
    tried.add(y);
    const page = await gcd<Page<GcdSeries>>(`/series/name/${q}/year/${y}/`).catch(empty);
    const hit = pickSeries(page.results, name);
    if (hit) return hit;
  }
  // Yıl tutmadı (Apple'da dijital baskı yılı): adla, ilk iki sayfada tam eşleşme.
  let url: string | null = `/series/name/${q}/`;
  for (let i = 0; i < 2 && url; i++) {
    const page: Page<GcdSeries> = await gcd<Page<GcdSeries>>(url).catch(empty);
    const hit = pickSeries(page.results, name);
    if (hit) return hit;
    url = page.next;
  }
  return null;
}

interface OverviewItem {
  issue_id: number;
  number: string;
  on_sale_date: string | null;
  key_date: string | null;
  longest_story: {
    script: string;
    pencils: string;
    inks: string;
    colors: string;
    characters: string;
    genre?: string;
  } | null;
}

/** "Phil Elliott (credited); Jane Doe [as J.D.]" → ["Phil Elliott", "Jane Doe"] */
export function creditNames(s: string | null | undefined): string[] {
  if (!s || /^(none|\?|)$/i.test(s.trim())) return [];
  return s
    .split(";")
    .map((x) => x.replace(/\[[^\]]*\]|\([^)]*\)|\?/g, "").trim())
    .filter((x) => x && !/^none$/i.test(x));
}

/** "Batman [Bruce Wayne]; Robin [Dick Grayson]; Villains: Joker" → ["Batman", "Robin", "Joker"] */
export function characterNames(s: string | null | undefined): string[] {
  if (!s) return [];
  return s
    .split(/;|\n/)
    .map((x) => x.replace(/^[^:]{0,30}:\s*/, "").replace(/\[[^\]]*\]|\([^)]*\)/g, "").trim())
    .flatMap((x) => x.split(",").map((y) => y.trim()))
    .filter((x) => x.length > 1 && x.length < 60);
}

/**
 * GCD hikâye türleri (comics.org, küçük harf, ";" ile ayrılır: "superhero; science fiction") → katalogdaki Türkçe
 * tür adları. Bilinmeyen tür atlanır.
 */
const GCD_GENRES: Record<string, string> = {
  superhero: "Süper Kahraman",
  "science fiction": "Bilim Kurgu",
  fantasy: "Fantastik",
  "horror-suspense": "Korku",
  horror: "Korku",
  crime: "Suç",
  "detective-mystery": "Gizem",
  mystery: "Gizem",
  humor: "Komedi",
  "humor-satire": "Komedi",
  satire: "Hiciv",
  adventure: "Macera",
  war: "Savaş",
  military: "Savaş",
  "western-frontier": "Vahşi Batı",
  western: "Vahşi Batı",
  romance: "Romantik",
  history: "Tarih",
  biography: "Biyografi",
  "non-fiction": "Kurgu Dışı",
  children: "Çocuk",
  teen: "Gençlik",
  political: "Siyaset",
  sports: "Spor",
  spy: "Casusluk",
  "martial arts": "Dövüş",
  drama: "Dram",
  domestic: "Gündelik Hayat",
  "slice of life": "Gündelik Hayat",
  "anthropomorphic-funny animals": "Komedi",
  religious: "Din",
};

export function gcdGenres(s: string | null | undefined): string[] {
  if (!s) return [];
  const out = s
    .split(/[;,]/)
    .map((x) => GCD_GENRES[x.trim().toLowerCase()])
    .filter((x): x is string => !!x);
  return [...new Set(out)].slice(0, 4);
}

export interface ComicDetail {
  gcdId: number;
  /** Katalogdaki Türkçe türler (GCD'nin hikâye türlerinden). */
  genres: string[];
  publisher: string | null;
  issues: number;
  yearBegan: number | null;
  staff: { name: string; role: string }[];
  characters: { name: string; character: string | null; photoUrl: string | null }[];
  publishStatus: "releasing" | "finished";
}

export async function getGcdDetail(series: GcdSeries): Promise<ComicDetail> {
  const id = gcdSeriesId(series);
  const [publisher, overview] = await Promise.all([
    series.publisher ? gcd<{ name: string }>(series.publisher).then((p) => p.name).catch(() => null) : null,
    gcd<Page<OverviewItem>>(`/series/${id}/overview/`).catch(() => null),
  ]);
  const story = overview?.results.find((i) => i.longest_story)?.longest_story ?? null;
  // Tür: ilk birkaç sayının uzun hikâyelerinde geçen türler (tek sayıda boş olabiliyor).
  const genres = gcdGenres(
    (overview?.results ?? [])
      .slice(0, 5)
      .map((i) => i.longest_story?.genre ?? "")
      .join(";"),
  );
  const staff: ComicDetail["staff"] = [];
  const add = (names: string[], role: string) => {
    for (const n of names) if (!staff.some((s) => s.name === n) && staff.length < 5) staff.push({ name: n, role });
  };
  add(creditNames(story?.script), "Yazar");
  add(creditNames(story?.pencils), "Çizer");
  add(creditNames(story?.inks), "Mürekkep");
  add(creditNames(story?.colors), "Renklendirme");
  const characters = [...new Set(characterNames(story?.characters))]
    .slice(0, 10)
    .map((name) => ({ name, character: null, photoUrl: null }));
  return {
    gcdId: id,
    genres,
    publisher,
    issues: series.active_issues.length,
    yearBegan: series.year_began,
    staff,
    characters,
    publishStatus: series.year_ended ? "finished" : "releasing",
  };
}

/**
 * Takvim: serinin yakında çıkacak sayıları (satış tarihi bugünden sonra; en fazla 6). Genel bakışın son sayfası.
 * Etiket Türkçe saklanır ("12. sayı"); istemci ve bildirim çevirir.
 */
export async function comicUpcomingIssues(gcdId: number, today: string): Promise<{ kind: "release"; date: string; label: string }[]> {
  const first = await gcd<Page<OverviewItem>>(`/series/${gcdId}/overview/`);
  let items = first.results;
  const size = first.results.length;
  if (first.next && size) {
    const last = Math.ceil(first.count / size);
    items = (await gcd<Page<OverviewItem>>(`/series/${gcdId}/overview/?page=${last}`)).results;
  }
  return items
    .filter((i) => i.on_sale_date && /^\d{4}-\d{2}-\d{2}$/.test(i.on_sale_date) && i.on_sale_date > today && i.number)
    .sort((a, b) => a.on_sale_date!.localeCompare(b.on_sale_date!))
    .slice(0, 6)
    .map((i) => ({ kind: "release" as const, date: i.on_sale_date!, label: `${i.number}. sayı` }));
}

/** Okuma / satın alma bağlantıları: Apple Books + GCD seri sayfası + Kindle'da arama. */
export function comicLinks(title: string, appleUrl: string | null, gcdId: number | null) {
  const q = encodeURIComponent(title);
  return [
    ...(appleUrl ? [{ provider: "Apple Books", url: appleUrl }] : []),
    { provider: "Amazon Kindle", url: `https://www.amazon.com/s?k=${q}&i=digital-text` },
    ...(gcdId ? [{ provider: "Grand Comics Database", url: `https://www.comics.org/series/${gcdId}/` }] : []),
  ];
}
