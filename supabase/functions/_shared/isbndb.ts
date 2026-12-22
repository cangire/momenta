// ISBNdb istemcisi: yeni Türkçe kitaplar ve hızlı kapaklar (Open Library'nin eksik kaldığı yer). Yalnızca Türkçe
// arayüzde ve kullanıcı arayınca çağrılır; ISBNDB_API_KEY yoksa bütünüyle kapalıdır.
// Şartlar: docs/third-party-terms.md → ISBNdb. Kurallar koda şöyle geçer:
// - Toplu / gece çekimi yok. Aynı arama 30 gün önbellekten (isbndb_cache) karşılanır.
// - Dönen her sonuç günlük haktan düşer (isbndb_claim); hak bitince sessizce atlanır.
// - ISBNdb'den gelen her alan işaretlidir (metadata.isbndb_*): abonelik biterse isbndb_purge() siler.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { appleBookGenres } from "./applebooks.ts";
import { lang } from "./i18n.ts";
import { isComicVolume, isJunkBook } from "./openlibrary.ts";
import { providerAlert } from "./provider-alert.ts";
import { normalize, titleMatchScore, wordOverlap } from "./text.ts";
import type { CatalogItem } from "./tmdb.ts";

const BASE = "https://api2.isbndb.com";
const PAGE_SIZE = 20;
const TIMEOUT_MS = 2500;
const CACHE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_WORKS = 8;
/** "Book cover not available" görselinin iki boyu (bayt); başka işaret yok. */
const EMPTY_COVERS = new Set([3531, 8841]);
const IMAGE_HOST = "https://images.isbndb.com/";

export interface IsbndbBook {
  title: string;
  isbn13?: string;
  authors?: string[] | null;
  language?: string | null;
  date_published?: string | null;
  pages?: number | null;
  image?: string | null;
  synopsis?: string | null;
  genres?: string[] | null;
  subjects?: string[] | null;
}

/** Aynı kitabın baskıları tek eser olarak. */
export interface IsbndbWork {
  /** external_ids anahtarı: ad + yazar soyadı (baskı değişse de aynı kalır). */
  externalId: string;
  title: string;
  author: string;
  year: number | null;
  pages: number | null;
  isbn: string;
  /** Kapağı olabilecek baskılar, en yeniden eskiye; hangisinin gerçek kapak olduğu pickCover ile anlaşılır. */
  covers: string[];
  cover: string | null;
  overview: string | null;
  genres: string[];
  editions: number;
  score: number;
}

/** "Yırtıcı" ve "Yirtici" aynı sayılır (ISBNdb'de Türkçe harfsiz kayıt çok). */
const fold = (s: string) => normalize(s).replace(/ı/g, "i");
const TURKISH_LETTERS = /[şçğıöüŞÇĞİÖÜ]/;
/** "Kar kokusu Roman", "Yırtıcı kuşlar zamanı: roman": tür adı kitabın adı değil. */
const KIND_AFTER_COLON = /\s*[:;]\s*(roman|öykü|öyküler|hikâye|hikaye|şiir|şiirler|anlatı|deneme|novel)$/iu;
const EDITION_NOTE = /(\s*[([][^)\]]*[)\]])+\s*$|\s+[-–]\s+[^-–]*(özel|ozel) (baskı|baski)$|\s+ciltli$/iu;
/** Boyama / çalışma kitabı, kutulu set, ajanda: katalogda kitap olarak istenmez. */
const NOT_A_BOOK =
  /turkiska|cilt tak[ıi]m|boyama kitab|çalışma kitab|calisma kitab|kutulu|\bseti\b|ajanda|\bdefteri?$/iu;

export function cleanTitle(t: string): string {
  return t.normalize("NFC").trim().replace(EDITION_NOTE, "").replace(KIND_AFTER_COLON, "").replace(/\s+/g, " ").trim();
}

/** Yazar soyadının ilk 5 harfi: Dostoyevski / Dostoevsky / Dostojevskij aynı; "Livaneli, Zülfü" da tutar. */
export function surnameKey(author: string): string {
  const last = author.includes(",") ? author.split(",")[0] : author;
  return (fold(last).split(" ").pop() ?? "").slice(0, 5);
}

export const workKey = (title: string, author: string) => `${fold(title)}|${surnameKey(author)}`;

/** Alt başlık ve sondaki tür adı, aynı yazarın o kısa adla kaydı varsa atılır ("Atomik alışkanlıklar: küçük…"). */
function shortTitle(title: string, author: string, known: Set<string>): string {
  // Paragraf uzunluğunda alt başlık her durumda atılır.
  const main = title.split(/\s*[:;]\s+/)[0];
  if (title.length > 60 && main.length >= 4) return main;
  const candidates = [main, title.replace(/\s+(roman|öykü|şiir)$/iu, "")];
  return candidates.find((c) => c !== title && c.length >= 2 && known.has(workKey(c, author))) ?? title;
}

const yearOf = (b: IsbndbBook) => {
  const y = Number(String(b.date_published ?? "").slice(0, 4));
  return y >= 1800 && y <= 2100 ? y : null;
};

const overviewOf = (b: IsbndbBook) => {
  const text = (b.synopsis ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();
  return text.length >= 40 ? text.slice(0, 3000) : null;
};

/** Baskıları esere toplar, aramaya uymayanları atar, puana göre sıralar. */
export function groupWorks(books: IsbndbBook[], query: string): IsbndbWork[] {
  const usable = books
    .map((b) => ({ b, title: cleanTitle(b.title ?? ""), author: (b.authors?.[0] ?? "").trim() }))
    .filter(
      ({ b, title, author }) =>
        title &&
        author &&
        surnameKey(author) &&
        !/^(unknown|anonim|kolektif|komisyon)\b/i.test(author) &&
        /^97[89]\d{10}$/.test(b.isbn13 ?? "") &&
        b.language === "tur" &&
        !NOT_A_BOOK.test(b.title) &&
        !isJunkBook({ title }) &&
        !isComicVolume({ title, subject: [...(b.subjects ?? []), ...(b.genres ?? [])] }),
    );
  const known = new Set(usable.map((x) => workKey(x.title, x.author)));
  const groups = new Map<string, typeof usable>();
  for (const x of usable) {
    const title = shortTitle(x.title, x.author, known);
    const key = workKey(title, x.author);
    groups.set(key, [...(groups.get(key) ?? []), { ...x, title }]);
  }

  const q = fold(query);
  return [...groups.entries()]
    .map(([key, list], index): IsbndbWork => {
      const newest = [...list].sort((a, b) => (yearOf(b.b) ?? 0) - (yearOf(a.b) ?? 0));
      const proper = (t: string) => t !== t.toLocaleUpperCase("tr");
      const named =
        list.find((x) => TURKISH_LETTERS.test(x.title) && proper(x.title)) ??
        list.find((x) => proper(x.title)) ??
        list[0];
      const years = list.map((x) => yearOf(x.b)).filter((y): y is number => y !== null);
      const overview = newest.map((x) => overviewOf(x.b)).find((o) => !!o) ?? null;
      const match = titleMatchScore([fold(named.title), ...list.map((x) => fold(x.author))], q);
      return {
        externalId: `work:${key}`,
        title: named.title,
        author: named.author,
        year: years.length ? Math.min(...years) : null,
        pages: newest.find((x) => x.b.pages)?.b.pages ?? null,
        isbn: newest[0].b.isbn13!,
        covers: newest.map((x) => x.b.image ?? "").filter((u) => u.startsWith(IMAGE_HOST)),
        cover: null,
        overview,
        genres: appleBookGenres(list.flatMap((x) => x.b.genres ?? [])),
        editions: list.length,
        // Alakasız sonuç: ne ad / yazar eşleşiyor ne de kelimelerin çoğu geçiyor.
        score:
          match > 0 || wordOverlap(fold(`${named.title} ${named.author}`), q) >= 0.6
            ? match + Math.log10(list.length * 5 + 1) - index * 0.03
            : -1,
      };
    })
    .filter((w) => w.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_WORKS);
}

/** Gerçek kapağı olan ilk baskı ("kapak yok" görseli boyutundan tanınır). En fazla 4 baskı denenir. */
export async function pickCover(urls: string[]): Promise<string | null> {
  const ok = await Promise.all(
    urls.slice(0, 4).map(async (u) => {
      try {
        const res = await fetch(u, { method: "HEAD", signal: AbortSignal.timeout(1500) });
        const size = Number(res.headers.get("content-length") ?? 0);
        return res.ok && size > 2000 && !EMPTY_COVERS.has(size);
      } catch {
        return false;
      }
    }),
  );
  return urls[ok.indexOf(true)] ?? null;
}

/** Türkçe arayüzde, anahtar varsa ve arama yeterince uzunsa. */
export const isbndbEnabled = (query: string) =>
  lang() !== "en" && fold(query).length >= 4 && !!Deno.env.get("ISBNDB_API_KEY");

/** Türkçe baskı araması. Hata, zaman aşımı ya da günlük hak bitince boş döner; aramayı düşürmez. */
export async function searchIsbndb(db: SupabaseClient, query: string): Promise<IsbndbWork[]> {
  if (!isbndbEnabled(query)) return [];
  const key = fold(query).slice(0, 100);
  const { data: hit } = await db.from("isbndb_cache").select("works, fetched_at").eq("query", key).maybeSingle();
  if (hit && Date.now() - Date.parse(hit.fetched_at) < CACHE_MS) return hit.works as IsbndbWork[];

  // Hak önce ayrılır (eşzamanlı aramalar sınırı aşmasın), sonra dönen sonuç sayısına göre düzeltilir.
  const { data: allowed } = await db.rpc("isbndb_claim", { p_results: PAGE_SIZE });
  if (!allowed) return [];
  const url = `${BASE}/books/${encodeURIComponent(query)}?page=1&pageSize=${PAGE_SIZE}&language=tr`;
  const res = await fetch(url, {
    headers: { Authorization: Deno.env.get("ISBNDB_API_KEY")!, "User-Agent": "Momenta/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await providerAlert("isbndb", res);
  // Sonuç yoksa 404 döner; saniyelik sınırda 429 (önbelleğe yazılmaz).
  if (!res.ok && res.status !== 404) return [];
  const books = res.ok ? (((await res.json()) as { books?: IsbndbBook[] }).books ?? []) : [];
  if (books.length < PAGE_SIZE) await db.rpc("isbndb_claim", { p_results: books.length - PAGE_SIZE });

  const works = groupWorks(books, query);
  await Promise.all(
    works.map(async (w) => {
      w.cover = await pickCover(w.covers);
      w.covers = [];
    }),
  );
  await db.from("isbndb_cache").upsert({ query: key, works, fetched_at: new Date().toISOString() });
  return works;
}

export function isbndbItem(w: IsbndbWork): CatalogItem {
  return {
    external_id: w.externalId,
    type: "book",
    title: w.title,
    original_title: w.author, // kitaplarda ikinci satırda yazar gösterilir
    year: w.year,
    poster_url: w.cover,
    genres: w.genres,
    metadata: {
      authors: [w.author],
      pages: w.pages,
      languages: ["tur"],
      edition_count: w.editions,
      vote_average: null,
      vote_count: 0,
      isbndb_only: true,
      isbndb_isbn: w.isbn,
      ...(w.cover ? { isbndb_cover: w.cover } : {}),
      ...(w.overview ? { isbndb_overview: w.overview } : {}),
    },
  };
}

type Scored = { item: CatalogItem; score: number };

/**
 * Open Library / katalog kitaplarıyla aynı olan eserler: kitap kendi kaydıyla kalır, kapağı ISBNdb'den gelir (Open
 * Library kapakları çok yavaş). Kalanlar yeni kitaptır.
 */
export function matchWorks<T extends Scored>(works: IsbndbWork[], books: T[]) {
  const byKey = new Map<string, T>();
  for (const b of books) {
    const author = (b.item.metadata.authors as string[] | undefined)?.[0];
    if (!author) continue;
    const key = workKey(cleanTitle(b.item.title), author);
    if (!byKey.has(key)) byKey.set(key, b);
  }
  const matched: { work: IsbndbWork; book: T }[] = [];
  const rest: IsbndbWork[] = [];
  for (const work of works) {
    const book = byKey.get(work.externalId.slice("work:".length));
    if (!book) {
      rest.push(work);
      continue;
    }
    matched.push({ work, book });
    if (work.cover) book.item.poster_url = work.cover;
    book.score = Math.max(book.score, work.score);
  }
  return { matched, rest };
}

/** Eserlerin katalogdaki kayıtları (external_id → media_id). */
export async function knownWorks(db: SupabaseClient, works: IsbndbWork[]): Promise<Map<string, string>> {
  if (!works.length) return new Map();
  const { data } = await db
    .from("external_ids")
    .select("external_id, media_id")
    .eq("source", "isbndb")
    .in(
      "external_id",
      works.map((w) => w.externalId),
    );
  return new Map((data ?? []).map((r) => [r.external_id as string, r.media_id as string]));
}
