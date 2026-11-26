// Open Library istemcisi: kitap araması ve detayı. Anahtar gerektirmez.

import { normalize, titleMatchScore } from "./text.ts";
import { isLatin, type CatalogItem } from "./tmdb.ts";

const BASE = "https://openlibrary.org";
const COVERS = "https://covers.openlibrary.org/b/id";
// Open Library bazen yavaş: aramayı bekletmemek için kısa zaman aşımı.
const TIMEOUT_MS = 4500;
// Uygulamayı tanıtan User-Agent (Open Library bunu rica ediyor); kişisel bilgi içermez.
const HEADERS = { "User-Agent": "Momenta/0.1 (https://github.com/cangire/momenta)" };

interface OlDoc {
  key: string; // "/works/OL123W"
  title: string;
  author_name?: string[];
  author_alternative_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  edition_count?: number;
  ratings_average?: number;
  ratings_count?: number;
  number_of_pages_median?: number;
}

/** Yazar adı Kiril/Arap vb. alfabedeyse Latin alfabesindeki ilk alternatifini kullan. */
function pickAuthor(d: OlDoc): string | null {
  const main = d.author_name?.[0];
  if (!main) return null;
  if (isLatin(main)) return main;
  return d.author_alternative_name?.find((a) => isLatin(a) && a === a.trim() && !/[.]{2,}/.test(a)) ?? main;
}

export interface BookSearchItem {
  item: CatalogItem;
  score: number;
}

export async function searchOpenLibrary(query: string, limit = 8): Promise<BookSearchItem[]> {
  const url = new URL(`${BASE}/search.json`);
  url.searchParams.set("q", query);
  url.searchParams.set("lang", "tr");
  url.searchParams.set("limit", "25");
  url.searchParams.set(
    "fields",
    "key,title,author_name,author_alternative_name,first_publish_year,cover_i,edition_count,ratings_average,ratings_count,number_of_pages_median",
  );
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  const { docs } = (await res.json()) as { docs: OlDoc[] };

  // Open Library'de aynı kitabın birden çok "eser" kaydı olabiliyor (ör. üç ayrı "Suç ve Ceza"):
  // başlık + yazara göre tekilleştir, en çok baskısı olanı tut.
  const byKey = new Map<string, OlDoc>();
  for (const d of docs) {
    const author = pickAuthor(d) ?? "";
    const k = `${normalize(d.title)}|${normalize(author).split(" ").pop()}`;
    const prev = byKey.get(k);
    if (!prev || (d.edition_count ?? 0) > (prev.edition_count ?? 0)) byKey.set(k, d);
  }

  return [...byKey.values()]
    .map((d, index) => {
      const workId = d.key.replace("/works/", "");
      const author = pickAuthor(d);
      const item: CatalogItem = {
        external_id: `book:${workId}`,
        type: "book",
        title: d.title,
        original_title: author, // kitaplarda ikinci satırda yazar gösterilir
        year: d.first_publish_year ?? null,
        poster_url: d.cover_i ? `${COVERS}/${d.cover_i}-L.jpg` : null,
        genres: [],
        metadata: {
          ol_work_id: workId,
          authors: author ? [author] : [],
          pages: d.number_of_pages_median ?? null,
          vote_average: d.ratings_average ? Math.round(d.ratings_average * 20) / 10 : null, // 5 → 10'luk
          vote_count: d.ratings_count ?? 0,
        },
      };
      // Bilinirlik: baskı sayısı + puanlayan sayısı.
      const popularity = (d.edition_count ?? 0) * 5 + (d.ratings_count ?? 0) * 2;
      const score =
        titleMatchScore([d.title, ...(d.author_name ?? []), author ?? ""], query) +
        Math.log10(popularity + 1) -
        index * 0.03;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export interface BookDetail {
  overview: string | null;
  subjects: string[];
  voteAverage: number | null;
}

/** Eser açıklaması ve konuları. Açıklamadaki Markdown linkleri sadeleştirilir. */
export async function getOpenLibraryDetail(workId: string): Promise<BookDetail> {
  const [work, ratings] = await Promise.all([
    fetch(`${BASE}/works/${workId}.json`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) }).then((r) =>
      r.ok ? (r.json() as Promise<{ description?: string | { value: string }; subjects?: string[] }>) : null,
    ),
    fetch(`${BASE}/works/${workId}/ratings.json`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) })
      .then((r) => (r.ok ? (r.json() as Promise<{ summary?: { average?: number } }>) : null))
      .catch(() => null),
  ]);

  const raw = typeof work?.description === "string" ? work.description : work?.description?.value;
  const overview = raw
    ? raw
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // [metin](link) → metin
        .replace(/\r/g, "")
        .split(/\n-{3,}\n/)[0] // altındaki "Contains / See also" bölümlerini at
        .trim()
    : null;

  return {
    overview,
    subjects: (work?.subjects ?? []).filter((s) => s.length < 30).slice(0, 4),
    voteAverage: ratings?.summary?.average ? Math.round(ratings.summary.average * 20) / 10 : null,
  };
}

/** Türkiye'deki kitap mağazalarında arama linkleri (fiyat değil, arama sayfası). */
export function bookStoreLinks(title: string, author: string | null): { provider: string; url: string }[] {
  const q = encodeURIComponent([title, author].filter(Boolean).join(" "));
  return [
    { provider: "Kitapyurdu", url: `https://www.kitapyurdu.com/index.php?route=product/search&filter_name=${q}` },
    { provider: "D&R", url: `https://www.dr.com.tr/search?q=${q}` },
    { provider: "Amazon.com.tr", url: `https://www.amazon.com.tr/s?k=${q}&i=stripbooks` },
  ];
}
