// OpenAlex istemcisi: akademik makaleler, tezler ve akademisyenler. Anahtar gerektirmez.
// DergiPark'taki Türkçe makalelerin çoğu da OpenAlex'te bulunur; açık erişim linkleri Unpaywall verisinden gelir.

import { nameMatchScore, titleMatchScore, wordOverlap } from "./text.ts";
import type { CatalogItem } from "./tmdb.ts";
import { L } from "./i18n.ts";
import { providerAlert } from "./provider-alert.ts";

const BASE = "https://api.openalex.org";
const TIMEOUT_MS = 6000;
// Makale, inceleme, konferans bildirisi, tez, ön baskı.
const TYPES = "article|review|conference-paper|dissertation|preprint";

const TYPE_TR: Record<string, string> = {
  article: "Makale",
  review: "Derleme",
  "conference-paper": "Bildiri",
  dissertation: "Tez",
  preprint: "Ön baskı",
};

// Konu gruplaması: OpenAlex'in 26 "alanı" (field). Sanat-beşeri ve sosyal bilimler çok geniş olduğu için
// orada bir alt düzey (subfield) kullanılır: Felsefe, Tarih, Edebiyat, Hukuk…
const FIELD_TR: Record<string, string> = {
  "Physics and Astronomy": "Fizik ve Astronomi", Medicine: "Tıp", "Agricultural and Biological Sciences": "Biyoloji ve Tarım",
  Engineering: "Mühendislik", "Computer Science": "Bilgisayar Bilimleri", "Environmental Science": "Çevre Bilimleri",
  "Business, Management and Accounting": "İşletme", "Biochemistry, Genetics and Molecular Biology": "Biyokimya ve Genetik",
  "Earth and Planetary Sciences": "Yer Bilimleri", "Economics, Econometrics and Finance": "Ekonomi",
  "Materials Science": "Malzeme Bilimi", Chemistry: "Kimya", Psychology: "Psikoloji", Mathematics: "Matematik",
  Neuroscience: "Sinirbilim", "Immunology and Microbiology": "İmmünoloji ve Mikrobiyoloji", "Health Professions": "Sağlık",
  Energy: "Enerji", "Decision Sciences": "Karar Bilimleri", Nursing: "Hemşirelik", Dentistry: "Diş Hekimliği",
  "Pharmacology, Toxicology and Pharmaceutics": "Farmakoloji", "Chemical Engineering": "Kimya Mühendisliği",
  Veterinary: "Veterinerlik", "Arts and Humanities": "Sanat ve Beşeri Bilimler", "Social Sciences": "Sosyal Bilimler",
};
const SUBFIELD_TR: Record<string, string> = {
  Philosophy: "Felsefe", History: "Tarih", "Literature and Literary Theory": "Edebiyat",
  "Language and Linguistics": "Dilbilim", "Religious studies": "Din Bilimleri", Music: "Müzik",
  "Visual Arts and Performing Arts": "Sanat", Archeology: "Arkeoloji", "Archeology (arts and humanities)": "Arkeoloji", Classics: "Klasik Bilimler",
  "History and Philosophy of Science": "Bilim Tarihi ve Felsefesi", Conservation: "Koruma ve Restorasyon",
  "Sociology and Political Science": "Sosyoloji ve Siyaset", Law: "Hukuk", Education: "Eğitim",
  "Political Science and International Relations": "Siyaset ve Uluslararası İlişkiler",
  "Geography, Planning and Development": "Coğrafya ve Planlama", Communication: "İletişim",
  Anthropology: "Antropoloji", "Cultural Studies": "Kültür Çalışmaları", "Library and Information Sciences": "Bilgi Bilimleri",
  "Urban Studies": "Kentsel Çalışmalar", Demography: "Demografi", "Public Administration": "Kamu Yönetimi",
  "Gender Studies": "Toplumsal Cinsiyet", "Health (social science)": "Sağlık Sosyolojisi", Linguistics: "Dilbilim",
};
const BROAD_FIELDS = new Set(["Arts and Humanities", "Social Sciences"]);

interface PrimaryTopic {
  field?: { display_name: string };
  subfield?: { id?: string; display_name: string };
}

/** Makalenin konusu: geniş alanlarda alt alan, diğerlerinde alan (Türkçe). */
function subjectOf(pt: PrimaryTopic | null | undefined): string | null {
  const field = pt?.field?.display_name;
  if (!field) return null;
  const sub = pt?.subfield?.display_name;
  if (BROAD_FIELDS.has(field) && sub) return SUBFIELD_TR[sub] ?? sub;
  return FIELD_TR[field] ?? field;
}

interface OaWork {
  primary_topic?: PrimaryTopic | null;
  id: string; // https://openalex.org/W123
  display_name: string;
  publication_year?: number;
  type?: string;
  language?: string;
  cited_by_count?: number;
  doi?: string | null;
  primary_location?: { source?: { display_name?: string } | null; landing_page_url?: string | null } | null;
  open_access?: { oa_url?: string | null; is_oa?: boolean };
  // Bazı yazarların OpenAlex kimliği yok (id: null).
  authorships?: { author: { id: string | null; display_name: string } }[];
  topics?: { display_name: string }[];
  abstract_inverted_index?: Record<string, number[]> | null;
}

const WORK_FIELDS =
  "id,display_name,publication_year,type,language,cited_by_count,doi,primary_location,open_access,authorships,topics,primary_topic";

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // Anahtarsız istekler IP başına ortak bir günlük bütçeyi paylaşıyor (Supabase sunucularında hızla
  // tükenir); kendi anahtarımızla ayrı bütçe kullanılır.
  const key = Deno.env.get("OPENALEX_API_KEY");
  if (key) url.searchParams.set("api_key", key);
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openalex", res);
  if (!res.ok) throw new Error(`OpenAlex hatası: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return (await res.json()) as T;
}

const shortId = (url: string) => url.split("/").pop()!;

/** TAMAMI BÜYÜK HARF başlıkları cümle düzenine çevir (DergiPark'ta sık görülüyor). */
function tidyTitle(t: string): string {
  const letters = t.replace(/[^\p{L}]/gu, "");
  if (letters.length < 12 || letters !== letters.toLocaleUpperCase("tr")) return t;
  const lower = t.toLocaleLowerCase("tr");
  return lower.charAt(0).toLocaleUpperCase("tr") + lower.slice(1);
}

function toArticleItem(w: OaWork): CatalogItem {
  const authors = (w.authorships ?? []).map((a) => a.author.display_name);
  const firstAuthors = authors.length > 2 ? `${authors[0]} vd.` : authors.join(", ");
  return {
    external_id: `article:${shortId(w.id)}`,
    type: "article",
    title: tidyTitle(w.display_name),
    original_title: firstAuthors || null, // ikinci satırda yazarlar
    year: w.publication_year ?? null,
    poster_url: null,
    // İlk tür konu (gruplama için), ikincisi yayın türü.
    genres: [subjectOf(w.primary_topic), TYPE_TR[w.type ?? ""] ?? "Makale"].filter((g): g is string => !!g),
    metadata: {
      openalex_id: shortId(w.id),
      authors: authors.slice(0, 10),
      // Kimliği olmayan yazarlar için boş dize: indeks hizası authors ile aynı kalsın.
      author_ids: (w.authorships ?? []).slice(0, 10).map((a) => (a.author.id ? shortId(a.author.id) : "")),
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
    .map((w, index) => {
      // Makaleler film/oyun aramalarını doldurmasın: sorgu kelimelerinin çoğu başlıkta geçmeli.
      const overlap = wordOverlap(w.display_name, query);
      return {
        item: toArticleItem(w),
        score:
          titleMatchScore([w.display_name], query) * 1.2 +
          overlap +
          Math.log10((w.cited_by_count ?? 0) + 1) * 0.7 -
          index * 0.05,
        match: overlap,
      };
    })
    .filter((x) => x.match >= 0.6)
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
    topics: [subjectOf(w.primary_topic), TYPE_TR[w.type ?? ""] ?? "Makale"].filter((g): g is string => !!g),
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
      role: L("Akademisyen", "Scholar"),
      photoUrl: null,
      knownFor: a.last_known_institutions?.[0]?.display_name ?? L(`${a.works_count} yayın`, `${a.works_count} works`),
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

/**
 * Rafın başındaki temalar: okuma köşesinin yayın çizgisiyle aynı (emek, eleştirel kuram, feminizm, ekoloji). Kelimeler
 * makalenin **başlığında** aranır. OpenAlex bir aramada en fazla 5 OR kabul ediyor: tema başına en çok 6 kelime.
 */
export const CORNER_THEMES: { name: string; terms: string[] }[] = [
  {
    name: "Emek ve Sınıf",
    terms: ['"işçi sınıfı"', "sendika", "grev", "güvencesizlik", '"emek süreci"', '"emek rejimi"'],
  },
  { name: "Eleştirel Kuram", terms: ["Marksist", "Marx", "Gramsci", "Althusser", "hegemonya", '"eleştirel teori"'] },
  {
    name: "Kapitalizm Eleştirisi",
    terms: ["kapitalizm", "neoliberal", "neoliberalizm", "metalaşma", "sömürü", "finansallaşma"],
  },
  {
    name: "Toplumsal Cinsiyet",
    terms: ["feminist", "feminizm", "ataerkil", '"kadın emeği"', '"ev içi emek"', '"toplumsal cinsiyet eşitsizliği"'],
  },
  {
    name: "Ekoloji ve Direniş",
    terms: [
      '"toplumsal hareketler"',
      '"sivil itaatsizlik"',
      '"iklim adaleti"',
      '"ekolojik kriz"',
      '"politik ekoloji"',
      '"kent hakkı"',
    ],
  },
];

/** Akademi rafının genel konuları (OpenAlex alt alanları), rafta görünecekleri sırayla: genel okura yakın olanlar. */
const CORNER_SUBFIELDS = [
  "1211", // Felsefe
  "1208", // Edebiyat
  "1202", // Tarih
  "1213", // Sanat
  "3312", // Sosyoloji ve Siyaset
  "3207", // Sosyal psikoloji
  "1204", // Arkeoloji
  "1210", // Müzik
  "3314", // Antropoloji
  "3315", // İletişim
];
/** Rafa hiç girmeyen konu (temalardan da): Din Bilimleri. */
const CORNER_EXCLUDED = "1212";
const subfieldId = (w: OaWork) => w.primary_topic?.subfield?.id?.split("/").pop();
const PER_SUBJECT = 5;
/** Aynı dergi bir konuyu doldurmasın (dergiler sayının bütün yazılarını aynı gün yayımlıyor). */
const PER_VENUE = 2;

/** OpenAlex'te dili "Türkçe" görünen ama başlığı İngilizce olan makaleler var: rafta yalnızca Türkçe başlıklar. */
export function looksTurkish(title: string): boolean {
  const t = title.replace(/t[üu]rk[iı]ye/giu, "");
  return /[çğışöüÇĞİŞÖÜ]/.test(t) || !/(^|\s)(the|of|and|for|with|in|an)(\s|$)/i.test(t);
}

const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Türkiye'den yazarların son `days` günde yayımlanmış, özeti olan, ücretsiz okunabilen Türkçe makaleleri; en yeniler. */
async function recentTurkish(days: number, extra: string, perPage: number): Promise<OaWork[]> {
  const now = Date.now();
  const { results } = await get<{ results: OaWork[] }>("/works", {
    filter: [
      "language:tr",
      "authorships.countries:TR",
      `from_publication_date:${isoDay(now - days * 86400_000)}`,
      // Dergiler ileri tarihli sayı bildirebiliyor.
      `to_publication_date:${isoDay(now)}`,
      "type:article",
      "has_abstract:true",
      "is_oa:true",
      extra,
    ].join(","),
    sort: "publication_date:desc",
    per_page: String(perPage),
    select: WORK_FIELDS,
  });
  return results.filter((w) => w.open_access?.oa_url && looksTurkish(w.display_name));
}

/**
 * Akademi rafı: önce temalar (`CORNER_THEMES`, son 1 yıl), sonra genel konular (son 6 ay). Konu başına 5, en yeniler;
 * bir makale yalnızca bir konuda. Atıf sayısına göre değil: yeni makalelerin atıfı henüz yok.
 */
export async function openAlexCorner(): Promise<CatalogItem[]> {
  const [general, ...themes] = await Promise.allSettled([
    recentTurkish(180, `primary_topic.subfield.id:${CORNER_SUBFIELDS.join("|")}`, 200),
    ...CORNER_THEMES.map((t) => recentTurkish(365, `title.search:${t.terms.join(" OR ")}`, 25)),
  ]);
  // Genel liste gelmezse hata: raf eski haliyle kalır. Bir tema gelmezse yalnızca o tema eksik olur.
  if (general.status === "rejected") throw general.reason;

  const used = new Set<string>();
  const pick = (works: OaWork[]): OaWork[] => {
    const list: OaWork[] = [];
    for (const w of works) {
      const venue = w.primary_location?.source?.display_name;
      if (list.length >= PER_SUBJECT) break;
      if (used.has(w.id)) continue;
      if (venue && list.filter((x) => x.primary_location?.source?.display_name === venue).length >= PER_VENUE) continue;
      used.add(w.id);
      list.push(w);
    }
    return list;
  };

  const items: CatalogItem[] = [];
  themes.forEach((r, i) => {
    if (r.status === "rejected") return console.warn(`Tema alınamadı (${CORNER_THEMES[i].name}):`, r.reason);
    for (const w of pick(r.value.filter((x) => subfieldId(x) !== CORNER_EXCLUDED))) {
      const item = toArticleItem(w);
      // Uygulama rafı ilk türe göre gruplar: temada konu yerine tema adı.
      items.push({ ...item, genres: [CORNER_THEMES[i].name, ...item.genres.slice(-1)] });
    }
  });
  for (const id of CORNER_SUBFIELDS) {
    items.push(
      ...pick(general.value.filter((w) => subfieldId(w) === id)).map(toArticleItem),
    );
  }
  return items;
}
