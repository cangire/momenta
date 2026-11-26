// OpenAlex istemcisi: akademik makaleler, tezler ve akademisyenler. Anahtar gerektirmez.
// DergiPark'taki Türkçe makalelerin çoğu da OpenAlex'te bulunur; açık erişim linkleri Unpaywall verisinden gelir.

import { nameMatchScore, titleMatchScore } from "./text.ts";
import type { CatalogItem } from "./tmdb.ts";

const BASE = "https://api.openalex.org";
const TIMEOUT_MS = 4000;
// Makale, inceleme, konferans bildirisi, tez, ön baskı.
const TYPES = "article|review|conference-paper|dissertation|preprint";

const TYPE_TR: Record<string, string> = {
  article: "Makale",
  review: "Derleme",
  "conference-paper": "Bildiri",
  dissertation: "Tez",
  preprint: "Ön baskı",
};

interface OaWork {
  id: string; // https://openalex.org/W123
  display_name: string;
  publication_year?: number;
  type?: string;
  language?: string;
  cited_by_count?: number;
  doi?: string | null;
  primary_location?: { source?: { display_name?: string } | null; landing_page_url?: string | null } | null;
  open_access?: { oa_url?: string | null; is_oa?: boolean };
  authorships?: { author: { id: string; display_name: string } }[];
  topics?: { display_name: string }[];
  abstract_inverted_index?: Record<string, number[]> | null;
}

const WORK_FIELDS =
  "id,display_name,publication_year,type,language,cited_by_count,doi,primary_location,open_access,authorships,topics";

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // Anahtarsız istekler IP başına ortak bir günlük bütçeyi paylaşıyor (Supabase sunucularında hızla
  // tükenir); kendi anahtarımızla ayrı bütçe kullanılır.
  const key = Deno.env.get("OPENALEX_API_KEY");
  if (key) url.searchParams.set("api_key", key);
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`OpenAlex hatası: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return (await res.json()) as T;
}

const shortId = (url: string) => url.split("/").pop()!;

function toArticleItem(w: OaWork): CatalogItem {
  const authors = (w.authorships ?? []).map((a) => a.author.display_name);
  const firstAuthors = authors.length > 2 ? `${authors[0]} vd.` : authors.join(", ");
  return {
    external_id: `article:${shortId(w.id)}`,
    type: "article",
    title: w.display_name,
    original_title: firstAuthors || null, // ikinci satırda yazarlar
    year: w.publication_year ?? null,
    poster_url: null,
    genres: [TYPE_TR[w.type ?? ""] ?? "Makale", ...(w.topics ?? []).slice(0, 1).map((t) => t.display_name)],
    metadata: {
      openalex_id: shortId(w.id),
      authors: authors.slice(0, 10),
      author_ids: (w.authorships ?? []).slice(0, 10).map((a) => shortId(a.author.id)),
      venue: w.primary_location?.source?.display_name ?? null,
      citations: w.cited_by_count ?? 0,
      doi: w.doi ?? null,
      oa_url: w.open_access?.oa_url ?? null,
      landing_url: w.primary_location?.landing_page_url ?? w.doi ?? null,
      language: w.language ?? null,
      // Ortak sıralama alanı: atıf sayısı "ne kadar bilindiği" yerine geçer.
      vote_count: w.cited_by_count ?? 0,
    },
  };
}

export interface ArticleSearchItem {
  item: CatalogItem;
  score: number;
}

export async function searchOpenAlex(query: string, limit = 5): Promise<ArticleSearchItem[]> {
  const { results } = await get<{ results: OaWork[] }>("/works", {
    search: query,
    filter: `type:${TYPES}`,
    per_page: "15",
    select: WORK_FIELDS,
  });
  return results
    .map((w, index) => ({
      item: toArticleItem(w),
      // Makaleler film/oyun aramalarını doldurmasın: başlık eşleşmesi şart, atıf etkisi daha düşük.
      score:
        titleMatchScore([w.display_name], query) * 1.2 +
        Math.log10((w.cited_by_count ?? 0) + 1) * 0.7 -
        index * 0.05,
      match: titleMatchScore([w.display_name], query),
    }))
    .filter((x) => x.match > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item, score }) => ({ item, score }));
}

/** OpenAlex özetleri "kelime → konumlar" biçiminde saklanır; düz metne çevir. */
function rebuildAbstract(index: Record<string, number[]> | null | undefined): string | null {
  if (!index) return null;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const p of positions) words[p] = word;
  const text = words.filter(Boolean).join(" ").trim();
  return text || null;
}

export interface ArticleDetail {
  overview: string | null;
  topics: string[];
  oaUrl: string | null;
  landingUrl: string | null;
  isThesis: boolean;
}

export async function getOpenAlexWork(id: string): Promise<ArticleDetail> {
  const w = await get<OaWork>(`/works/${id}`, { select: `${WORK_FIELDS},abstract_inverted_index` });
  return {
    overview: rebuildAbstract(w.abstract_inverted_index),
    topics: [TYPE_TR[w.type ?? ""] ?? "Makale", ...(w.topics ?? []).slice(0, 3).map((t) => t.display_name)],
    oaUrl: w.open_access?.oa_url ?? null,
    landingUrl: w.primary_location?.landing_page_url ?? w.doi ?? null,
    isThesis: w.type === "dissertation",
  };
}

// ---------------------------------------------------------------------------
// Akademisyenler

export interface ScholarResult {
  id: string;
  name: string;
  role: string;
  photoUrl: null;
  knownFor: string | null;
  score: number;
}

export async function searchOpenAlexAuthors(query: string): Promise<ScholarResult[]> {
  const { results } = await get<{
    results: {
      id: string;
      display_name: string;
      works_count: number;
      cited_by_count: number;
      last_known_institutions?: { display_name: string }[];
    }[];
  }>("/authors", {
    search: query,
    per_page: "5",
    select: "id,display_name,works_count,cited_by_count,last_known_institutions",
  });
  return results
    .filter((a) => a.works_count >= 10 && nameMatchScore(a.display_name, query) > 0)
    .slice(0, 2)
    .map((a) => ({
      id: `oa:${shortId(a.id)}`,
      name: a.display_name,
      role: "Akademisyen",
      photoUrl: null,
      knownFor: a.last_known_institutions?.[0]?.display_name ?? `${a.works_count} yayın`,
      // Akademisyenler ancak adları gerçekten aranıyorsa öne çıksın.
      score: nameMatchScore(a.display_name, query) + Math.log10(a.cited_by_count + 1) * 0.5,
    }));
}

export interface ScholarDetail {
  name: string;
  institution: string | null;
  works: CatalogItem[];
  worksCount: number;
  citations: number;
}

export async function getOpenAlexAuthor(id: string): Promise<ScholarDetail> {
  const [author, works] = await Promise.all([
    get<{ display_name: string; works_count: number; cited_by_count: number; last_known_institutions?: { display_name: string }[] }>(
      `/authors/${id}`,
      { select: "display_name,works_count,cited_by_count,last_known_institutions" },
    ),
    get<{ results: OaWork[] }>("/works", {
      filter: `author.id:${id}`,
      sort: "cited_by_count:desc",
      per_page: "60",
      select: WORK_FIELDS,
    }),
  ]);
  return {
    name: author.display_name,
    institution: author.last_known_institutions?.[0]?.display_name ?? null,
    works: works.results.map(toArticleItem),
    worksCount: author.works_count,
    citations: author.cited_by_count,
  };
}

/** YÖK Ulusal Tez Merkezi'nin herkese açık API'si yok; kullanıcıyı arama sayfasına yönlendiririz. */
export const YOK_TEZ_URL = "https://tez.yok.gov.tr/UlusalTezMerkezi/";
