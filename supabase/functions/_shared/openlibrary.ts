// Open Library istemcisi: kitap araması ve detayı. Anahtar gerektirmez.

import { nameMatchScore, normalize, titleMatchScore } from "./text.ts";
import { isLatin, type CatalogItem } from "./tmdb.ts";
import { L, lang, localMedia } from "./i18n.ts";
import { providerAlert } from "./provider-alert.ts";

const BASE = "https://openlibrary.org";
const COVERS = "https://covers.openlibrary.org/b/id";
// Open Library bazen yavaş: aramayı bekletmemek için kısa zaman aşımı.
const TIMEOUT_MS = 10000; // arka planda tamamlanabilir; arama yanıtı bunu beklemez
// Uygulamayı tanıtan User-Agent (Open Library bunu rica ediyor); kişisel bilgi içermez.
// Open Library, uygulama adı ve sitesiyle kendini tanıtan istemcilere daha yüksek hız sınırı tanıyor.
const HEADERS = { "User-Agent": "Momenta/1.0 (https://cangires-team-momenta.expo.app)" };

interface OlDoc {
  key: string; // "/works/OL123W"
  author_key?: string[];
  title: string;
  author_name?: string[];
  author_alternative_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  edition_count?: number;
  ratings_average?: number;
  ratings_count?: number;
  number_of_pages_median?: number;
  subject?: string[];
  /** Baskıların dilleri (ISO 639-2: "tur", "eng", "ind"…). */
  language?: string[];
  /** İstenen dile (lang parametresi) en uygun baskı; Open Library seçer. */
  editions?: { docs?: OlEdition[] };
}

interface OlEdition {
  title?: string;
  language?: string[];
  cover_i?: number;
}

/** Open Library'nin baskı seçimi için dil: Türkçe arayüzde Türkçe baskı, İngilizcede İngilizce. */
const olLang = () => (lang() === "en" ? "en" : "tr");

/**
 * Eserin arayüz dilindeki baskısının adı ve kapağı: Türkçe arayüzde Türkçe baskı ("Harry Potter and the Goblet of
 * Fire" → "Harry Potter ve Ateş Kadehi"), yoksa İngilizce baskı (Witcher'ın Lehçe "Ostatnie Życzenie"i → "The Last
 * Wish"); İngilizce arayüzde İngilizce baskı. Uygun baskı yoksa null (eser adı kalır).
 */
export function localEdition(d: Pick<OlDoc, "title" | "editions">): { title: string; coverId: number | null } | null {
  const e = d.editions?.docs?.[0];
  const title = cleanEditionTitle(e?.title ?? "");
  if (!e || !title) return null;
  const langs = e.language ?? [];
  const ok = langs.includes("eng") || (lang() !== "en" && langs.includes("tur"));
  // Tamamı büyük harf ("TAGEBUCHER 1910-1923") baskı kaydı özensiz: eser adı kalır. Dili yanlış etiketlenmiş baskı
  // (Kiril alfabesiyle "Последнее желание", dili "eng") da alınmaz.
  if (!ok || !isLatin(title) || title === title.toLocaleUpperCase("tr") || normalize(title) === normalize(d.title)) {
    return null;
  }
  return { title, coverId: e.cover_i ?? null };
}

/**
 * Open Library'nin seçtiği baskı aramadaki kelimelere göre değişiyor: Witcher'da İtalyanca / Lehçe baskı, Harry
 * Potter'da Türkçe harfleri olmayan baskı ("Harry Potter ve sirlar odasi"). Bu eserler için tek toplu sorguyla
 * yalnızca arayüz dilindeki (Türkçede Türkçe, yoksa İngilizce) baskılar istenir; Open Library o zaman uygun olanı
 * seçer ("The Last Wish", "Harry Potter ve Sırlar Odası"). Hata ya da gecikmede ilk seçim kalır.
 */
export async function improveEditions(docs: OlDoc[]): Promise<void> {
  const wanted = lang() === "en" ? ["eng"] : ["tur", "eng"];
  const needs = docs
    .filter((d) => {
      if (!d.language?.some((l) => wanted.includes(l))) return false;
      const local = localEdition(d);
      if (!local) return true;
      const picked = d.editions?.docs?.[0];
      // Türkçe baskı seçilmiş ama adında Türkçe harf yok: düzgün yazılmış başka Türkçe baskı olabilir.
      return lang() !== "en" && !!picked?.language?.includes("tur") && !TURKISH_LETTERS.test(local.title);
    })
    .slice(0, 12);
  if (!needs.length) return;
  try {
    const url = new URL(`${BASE}/search.json`);
    url.searchParams.set(
      "q",
      `key:(${needs.map((d) => `"${d.key}"`).join(" OR ")}) AND language:(${wanted.join(" OR ")})`,
    );
    url.searchParams.set("lang", olLang());
    url.searchParams.set("limit", String(needs.length));
    url.searchParams.set("fields", "key,editions,editions.title,editions.language,editions.cover_i");
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(EDITIONS_TIMEOUT_MS) });
    await providerAlert("openlibrary", res);
    if (!res.ok) return;
    const { docs: better } = (await res.json()) as { docs: Pick<OlDoc, "key" | "editions">[] };
    const byKey = new Map(better.map((b) => [b.key, b.editions?.docs?.[0]]));
    for (const d of needs) {
      const e = byKey.get(d.key);
      if (!e) continue;
      const next = localEdition({ title: d.title, editions: { docs: [e] } });
      if (!next) continue;
      const cur = localEdition(d);
      // Var olan Türkçe seçim yalnızca Türkçe harfli bir adla değişir.
      if (cur && !TURKISH_LETTERS.test(next.title)) continue;
      d.editions = { docs: [e] };
    }
  } catch (e) {
    console.warn("Open Library baskı seçimi iyileştirilemedi:", e);
  }

  // Hâlâ uygun baskısı olmayanlar (Open Library dili yanlış etiketlenmiş baskıyı seçiyor: Kiril "Последнее
  // желание", dili "eng"): eserin baskı listesinden en sık geçen uygun ad. En fazla 4 eser, paralel.
  const still = needs.filter((d) => !localEdition(d)).slice(0, 4);
  await Promise.all(
    still.map(async (d) => {
      try {
        const res = await fetch(`${BASE}${d.key}/editions.json?limit=100`, {
          headers: HEADERS,
          signal: AbortSignal.timeout(EDITIONS_TIMEOUT_MS),
        });
        if (!res.ok) return;
        const { entries } = (await res.json()) as { entries?: OlEditionEntry[] };
        const e = pickFromEditions(d.title, entries ?? []);
        if (e) d.editions = { docs: [e] };
      } catch {
        // ilk seçim kalır
      }
    }),
  );
}

export interface OlEditionEntry {
  title?: string;
  languages?: { key: string }[];
  covers?: number[];
}

/**
 * Baskı listesinden arayüz dilindeki baskı: Türkçede önce Türkçe (Türkçe harfli adlar önde), yoksa İngilizce. Birden
 * çok yazımda en sık geçen ad ("Last Wish" ×8, "The Last Wish" ×9 → "The Last Wish").
 */
export function pickFromEditions(workTitle: string, entries: OlEditionEntry[]): OlEdition | null {
  const order = lang() === "en" ? ["eng"] : ["tur", "eng"];
  for (const code of order) {
    const found = entries
      .filter((e) => e.languages?.some((l) => l.key === `/languages/${code}`))
      .map((e) => ({
        e,
        local: localEdition({ title: workTitle, editions: { docs: [{ title: e.title, language: [code] }] } }),
      }))
      .filter((x): x is { e: OlEditionEntry; local: { title: string; coverId: number | null } } => !!x.local);
    if (!found.length) continue;
    const pool =
      code === "tur" && found.some((x) => TURKISH_LETTERS.test(x.local.title))
        ? found.filter((x) => TURKISH_LETTERS.test(x.local.title))
        : found;
    const counts = new Map<string, number>();
    for (const x of pool) counts.set(x.local.title, (counts.get(x.local.title) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const pick =
      pool.find((x) => x.local.title === best && x.e.covers?.some((c) => c > 0)) ??
      pool.find((x) => x.local.title === best)!;
    return { title: best, language: [code], cover_i: pick.e.covers?.find((c) => c > 0) };
  }
  return null;
}

const EDITIONS_TIMEOUT_MS = 4000;

/** Baskı adındaki seri / baskı eki: "Harry Potter and the Deathly Hallows (Harry Potter, Book 7)" → ana ad. */
function cleanEditionTitle(t: string): string {
  return t.replace(/\s*[(\[][^)\]]*[)\]]\s*$/, "").trim();
}

export interface BookToMatch {
  title: string;
  author: string | null;
  isbn: string | null;
}

/** Aynı istek bazen 1, bazen 20+ saniye sürüyor (2026-12-26); yarıda kesilip yinelenince genelde hemen geliyor. */
async function olRetry<T>(url: URL, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await olJson<T>(url);
    } catch (e) {
      if (i >= tries) throw e;
    }
  }
}

async function olJson<T>(url: URL): Promise<T> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openlibrary", res);
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Aktarılan başlık ile bulunan eser: 2 = aynı ad, 1 = biri ötekinin başı ("Körlük" ↔ "Körlük - Görmek" seti), 0 = başka
 * kitap. Alt başlık ve baskı eki fark etmez.
 */
export function sameBook(d: Pick<OlDoc, "title" | "editions">, title: string): 0 | 1 | 2 {
  const main = (t: string) => normalize(t.split(/[:(\[]/)[0]).replace(/ı/g, "i");
  const wanted = main(title);
  const names = [d.title, d.editions?.docs?.[0]?.title].map((t) => (t ? main(t) : "")).filter(Boolean);
  if (!wanted) return 0;
  if (names.includes(wanted)) return 2;
  const starts = (long: string, short: string) => short.length > 3 && long.startsWith(`${short} `);
  return names.some((n) => starts(n, wanted) || starts(wanted, n)) ? 1 : 0;
}

/**
 * Goodreads / StoryGraph dosyasındaki kitapları eserlere eşler (en fazla 25). Önce hepsi tek istekte ISBN'le, sonra
 * eser bilgileri tek istekte; ISBN'i olmayan ya da bulunamayanlar ad + yazarla, ikişer ikişer aranır.
 */
export async function matchBooks(books: BookToMatch[]): Promise<(CatalogItem | null)[]> {
  const works: (string | null)[] = books.map(() => null);
  const isbns = [...new Set(books.map((b) => b.isbn).filter((i): i is string => !!i))];
  if (isbns.length) {
    const url = new URL(`${BASE}/api/books`);
    url.searchParams.set("bibkeys", isbns.map((i) => `ISBN:${i}`).join(","));
    url.searchParams.set("jscmd", "details");
    url.searchParams.set("format", "json");
    // ISBN sorgusu hiç yanıt vermezse aktarma durmaz: hepsi adla aranır.
    const found = await olRetry<Record<string, { details?: { works?: { key: string }[] } }>>(url).catch((e) => {
      console.warn("ISBN sorgusu olmadı:", e);
      return {} as Record<string, { details?: { works?: { key: string }[] } }>;
    });
    books.forEach((b, i) => (works[i] = found[`ISBN:${b.isbn}`]?.details?.works?.[0]?.key ?? null));
  }

  const docs = new Map<string, OlDoc>();
  const keys = [...new Set(works.filter((w): w is string => !!w && /^\/works\/OL\d+W$/.test(w)))];
  if (keys.length) {
    const url = new URL(`${BASE}/search.json`);
    url.searchParams.set("q", `key:(${keys.map((k) => `"${k}"`).join(" OR ")})`);
    url.searchParams.set("lang", olLang());
    url.searchParams.set("limit", String(keys.length));
    url.searchParams.set("fields", DOC_FIELDS);
    for (const d of (await olRetry<{ docs: OlDoc[] }>(url)).docs) docs.set(d.key, d);
  }

  const picked: (OlDoc | null)[] = works.map((w) => (w && docs.get(w)) || null);
  const missing = picked.flatMap((d, i) => (d || !books[i].title ? [] : [i]));
  let next = 0;
  const worker = async () => {
    while (next < missing.length) {
      const i = missing[next++];
      const { title, author } = books[i];
      const url = new URL(`${BASE}/search.json`);
      url.searchParams.set("title", title.split(/[:(\[]/)[0].trim() || title);
      if (author) url.searchParams.set("author", author);
      url.searchParams.set("lang", olLang());
      url.searchParams.set("limit", "5");
      url.searchParams.set("fields", DOC_FIELDS);
      try {
        const hits = (await olRetry<{ docs: OlDoc[] }>(url, 2)).docs.filter((d) => sameBook(d, title) && !isJunkBook(d));
        picked[i] = hits.sort(
          (a, b) => sameBook(b, title) - sameBook(a, title) || (b.edition_count ?? 0) - (a.edition_count ?? 0),
        )[0] ?? null;
      } catch (e) {
        console.warn("Kitap adla aranamadı:", e);
      }
    }
  };
  await Promise.all([worker(), worker()]);

  return picked.map((d) => (d ? toBookItem(d) : null));
}

// Open Library konuları İngilizce ve dağınık ("Fiction, fantasy, general", "Hobbits"): yaygın olanlar Türkçe türlere
// eşlenir (aramada tür filtresi için); en fazla 3 tür.
const SUBJECT_GENRES: [RegExp, string][] = [
  [/fantasy|fantastic/i, "Fantastik"],
  [/science fiction|sci-fi/i, "Bilim Kurgu"],
  [/mystery|detective|crime/i, "Polisiye"],
  [/thriller|suspense/i, "Gerilim"],
  [/horror|ghost/i, "Korku"],
  [/romance|love stories/i, "Romantik"],
  [/historical fiction|history/i, "Tarih"],
  [/biography|autobiography|memoir/i, "Biyografi"],
  [/philosophy/i, "Felsefe"],
  [/poetry|poems/i, "Şiir"],
  [/juvenile|children/i, "Çocuk"],
  [/young adult/i, "Gençlik"],
  [/humor|comic|satire/i, "Mizah"],
  [/psychology/i, "Psikoloji"],
  [/science(?! fiction)|physics|biology/i, "Bilim"],
  [/classic/i, "Klasik"],
  [/adventure/i, "Macera"],
  [/\bwar\b/i, "Savaş"],
  [/religion|spiritual/i, "Din"],
  [/drama|plays/i, "Oyun / Drama"],
  [/fiction|novel/i, "Roman"],
];

export function subjectGenres(subjects: string[] | undefined): string[] {
  const out: string[] = [];
  for (const [re, genre] of SUBJECT_GENRES) {
    if (out.length >= 3) break;
    if (!out.includes(genre) && (subjects ?? []).slice(0, 25).some((s) => re.test(s))) out.push(genre);
  }
  return out;
}

/** Temiz görünen bir yazar adı mı? ("F. M. DOSTOIEVSKY", "… [et al.]" gibi kayıtları ele.) */
const isCleanName = (a: string) => {
  const words = a.trim().split(/\s+/);
  return isLatin(a) && !/[.\[\],;]/.test(a) && a !== a.toUpperCase() && words.length >= 2 && words.length <= 4;
};

/** Yazar adı Kiril/Arap vb. alfabedeyse Latin alfabesindeki düzgün bir alternatifini kullan. */
function pickAuthor(d: OlDoc): string | null {
  const main = d.author_name?.[0];
  if (!main) return null;
  if (isLatin(main)) return main;
  return d.author_alternative_name?.find(isCleanName) ?? main;
}

/** "Kürk Mantolu Madonna ; Özel Baskı" ve "Kürk mantolu madonna. Büyük hikâye" → aynı anahtar. */
const baseTitle = (t: string) => normalize(t.split(/\s*[;]\s*|\.\s+/)[0]).replace(/ı/g, "i");

const DOC_FIELDS =
  "key,title,author_name,author_key,author_alternative_name,first_publish_year,cover_i,edition_count,ratings_average,ratings_count,number_of_pages_median,subject,language,editions,editions.title,editions.language,editions.cover_i";

function toBookItem(d: OlDoc): CatalogItem {
  const workId = d.key.replace("/works/", "");
  const author = pickAuthor(d);
  const local = localEdition(d);
  const title = local?.title ?? d.title;
  const coverId = local?.coverId ?? d.cover_i;
  const poster = coverId ? `${COVERS}/${coverId}-L.jpg` : null;
  return {
    external_id: `book:${workId}`,
    type: "book",
    title,
    original_title: author, // kitaplarda ikinci satırda yazar gösterilir
    year: d.first_publish_year ?? null,
    poster_url: poster,
    genres: subjectGenres(d.subject),
    metadata: {
      ol_work_id: workId,
      authors: author ? [author] : [],
      author_keys: d.author_key?.slice(0, 1) ?? [],
      pages: d.number_of_pages_median ?? null,
      vote_average: d.ratings_average ? Math.round(d.ratings_average * 20) / 10 : null, // 5 → 10'luk
      vote_count: d.ratings_count ?? 0,
      // Dil filtresi için (isOffLanguage): katalogdan yapılan yedek aramada da uygulanır.
      languages: compactLanguages(d.language),
      edition_count: d.edition_count ?? 0,
      work_title: d.title,
      // İngilizce istek: upsert_media_batch var olan kaydın Türkçe adını ezmez, İngilizce adı metadata.en'e yazar
      // (TMDB ile aynı; veritabanındaki loc_title İngilizce kullanıcıya bunu gösterir).
      ...(lang() === "en" ? { _lang: "en", en: { title, poster_url: poster } } : {}),
    },
  };
}

/** Baskı dilleri: Türkçe ve İngilizce öne, en fazla 12 (boş dizi = Open Library'de dil yok). */
export function compactLanguages(langs: string[] | undefined): string[] {
  const all = langs ?? [];
  const main: string[] = all.filter((l) => l === "tur" || l === "eng");
  return [...main, ...all.filter((l) => !main.includes(l))].slice(0, 12);
}

/** Katalogdaki kitap kaydı (metadata) için dil filtresi; dil bilgisi henüz yoksa elenmez. */
export function isOffLanguageItem(item: { title: string; metadata: Record<string, unknown> }, query: string): boolean {
  const m = item.metadata;
  const arr = (v: unknown) => (Array.isArray(v) ? (v as string[]) : undefined);
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  return isOffLanguage(
    {
      title: item.title,
      author_name: arr(m.authors),
      language: arr(m.languages),
      edition_count: num(m.edition_count),
      ratings_count: num(m.vote_count),
    },
    query,
  );
}

/**
 * Eserlerin baskı dilleri ve baskı sayısı, tek istekte (en fazla 40 eser). Gece işi book-details eski katalog
 * kayıtlarını bununla doldurur.
 */
export async function getWorkLanguages(
  workIds: string[],
): Promise<Map<string, { languages: string[]; editions: number }>> {
  const ids = workIds.filter((w) => /^OL\d+W$/.test(w)).slice(0, 40);
  const out = new Map<string, { languages: string[]; editions: number }>();
  if (!ids.length) return out;
  const url = new URL(`${BASE}/search.json`);
  url.searchParams.set("q", `key:(${ids.map((w) => `"/works/${w}"`).join(" OR ")})`);
  url.searchParams.set("fields", "key,language,edition_count");
  url.searchParams.set("limit", "50");
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openlibrary", res);
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  const { docs } = (await res.json()) as { docs: { key: string; language?: string[]; edition_count?: number }[] };
  for (const d of docs) {
    out.set(d.key.replace("/works/", ""), { languages: compactLanguages(d.language), editions: d.edition_count ?? 0 });
  }
  return out;
}

const TURKISH_LETTERS = /[şçğıöüŞÇĞİÖÜ]/;
/** Çok bilinen eser: dili ne olursa olsun gösterilir (Kafka'nın Almanca adıyla kayıtlı eserleri gibi). */
const isWellKnown = (d: Pick<OlDoc, "edition_count" | "ratings_count">) =>
  (d.edition_count ?? 0) >= 20 || (d.ratings_count ?? 0) >= 20;

/**
 * Arama sonucundan çıkarılacak kitap mı? Open Library Türkçe istense de başka dillerde sonuç döndürüyor
 * ("ekonomi" → Endonezce ders kitapları, "futbol" → İspanyolca) ve eşleşmede Türkçe harfleri yok sayıyor
 * ("aşk" → "Go Ask Alice"). Dili bilinmeyen kayıt ("Suc ve Ceza") çıkarılmaz.
 */
export function isOffLanguage(
  d: Pick<OlDoc, "title" | "author_name" | "language" | "edition_count" | "ratings_count" | "editions">,
  query: string,
): boolean {
  const langs = d.language ?? [];
  if (langs.length === 0 || langs.includes("tur")) return false;
  // Türkçe ya da İngilizce baskısı olmayan, az bilinen kitap.
  if (!langs.includes("eng") && !isWellKnown(d)) return true;
  // Aramadaki Türkçe harfli kelime başlıkta / yazarda harfiyle geçmiyor: harf farkıyla eşleşmiş yabancı kitap.
  const lower = (s: string) => s.toLocaleLowerCase("tr");
  const haystack = lower([d.title, d.editions?.docs?.[0]?.title ?? "", ...(d.author_name ?? [])].join(" "));
  const words = lower(query)
    .split(/\s+/)
    .filter((w) => TURKISH_LETTERS.test(w));
  return words.some((w) => !haystack.includes(w));
}

const COMIC_SUBJECT = /\bmanga\b|graphic novel|comic books?, strips|comics & graphic|cartoons and comics|comic strip/i;
const MANGA_SUBJECT = /form:manga|east asian style/i;
const KANA_HANGUL = /[\u3040-\u30ff\uac00-\ud7af]/;
const VOLUME =
  /\b(vol\.?|volume|cilt|tome|band)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b|\s\d{1,3}$|\bthe manga\b|film comics?\b/i;

/**
 * Manga / çizgi roman cildi mi? Bunların kendi türleri var (manga: AniList, çizgi roman: Apple / GCD); kitap
 * aramasında gösterilmez. Open Library'de romanların eserleri de uyarlamaları yüzünden "Comic books, strips" konusu
 * taşıyabiliyor (Dune, Hobbit): yalnızca konu yetmez, başlıkta cilt numarası / Japonca-Korece yazı ya da açık manga
 * işareti de aranır.
 */
export function isComicVolume(d: Pick<OlDoc, "title" | "subject">): boolean {
  const subjects = (d.subject ?? []).slice(0, 40);
  if (subjects.some((x) => MANGA_SUBJECT.test(x)) || /\(comic\)/i.test(d.title)) return true;
  return subjects.some((x) => COMIC_SUBJECT.test(x)) && (KANA_HANGUL.test(d.title) || VOLUME.test(d.title));
}

/**
 * Kitap olmayan / çöp kayıt mı? Open Library'de boyama kitapları, film quiz'leri, defter / günlük ürünleri, çizgi roman
 * uyarlamaları ve bahis spam'i de "eser" olarak var. "A Journal of the Plague Year" gibi başlıklar kalır (defter yalnızca
 * başlık sonunda); "Pop Quiz" (roman) kalır.
 */
const JUNK_TITLE =
  /colou?ring book|activity book|sticker book|\btrivia\b|\bquizzes\b|\bquiz\b.*\b(questions|answers|trivia)\b|\b(journal|notebook|planner|sketchbook)$|\bbet(ting)? sites?\b|\bcasino\b|[cç]izgi roman/i;

export const isJunkBook = (d: Pick<OlDoc, "title">) => JUNK_TITLE.test(d.title.trim());

/** Aynı kitabın kopya eser kayıtlarını ana başlığa göre tekilleştirir. */
function dedupeBooks(docs: OlDoc[]): OlDoc[] {
  const rank = (d: OlDoc) =>
    (d.author_name?.length ? 1_000_000 : 0) + (d.cover_i ? 100_000 : 0) + (d.edition_count ?? 0);
  const byKey = new Map<string, OlDoc>();
  for (const d of docs) {
    const k = baseTitle(localEdition(d)?.title ?? d.title);
    const prev = byKey.get(k);
    if (!prev || rank(d) > rank(prev)) byKey.set(k, d);
  }
  return [...byKey.values()];
}

export interface BookSearchItem {
  item: CatalogItem;
  score: number;
}

export async function searchOpenLibrary(query: string, limit = 8): Promise<BookSearchItem[]> {
  const url = new URL(`${BASE}/search.json`);
  url.searchParams.set("q", query);
  url.searchParams.set("lang", olLang());
  url.searchParams.set("limit", "25");
  url.searchParams.set("fields", DOC_FIELDS);
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openlibrary", res);
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  const { docs } = (await res.json()) as { docs: OlDoc[] };
  await improveEditions(docs);

  // Open Library'de aynı kitabın birden çok "eser" kaydı olabiliyor (ör. üç ayrı "Suç ve Ceza",
  // "Özel Baskı" ekli kopyalar): ana başlığa göre tekilleştir, yazarı olan ve en çok baskısı olanı tut.
  return dedupeBooks(docs.filter((d) => !isOffLanguage(d, query) && !isComicVolume(d) && !isJunkBook(d)))
    .map((d, index) => {
      const item = toBookItem(d);
      const author = pickAuthor(d);
      // Bilinirlik: baskı sayısı + puanlayan sayısı.
      const popularity = (d.edition_count ?? 0) * 5 + (d.ratings_count ?? 0) * 2;
      const score =
        titleMatchScore([d.title, localEdition(d)?.title, ...(d.author_name ?? []), author ?? ""], query) +
        Math.log10(popularity + 1) -
        index * 0.03;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** ISBN'i bu olan kitabın eser kaydı (ISBNdb'den çıkış: kitabın bilgisi Open Library'ye geçirilir). */
export async function findOpenLibraryByIsbn(isbn: string): Promise<CatalogItem | null> {
  const url = new URL(`${BASE}/search.json`);
  url.searchParams.set("q", `isbn:${isbn}`);
  url.searchParams.set("lang", olLang());
  url.searchParams.set("limit", "1");
  url.searchParams.set("fields", DOC_FIELDS);
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openlibrary", res);
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  const d = ((await res.json()) as { docs: OlDoc[] }).docs[0];
  return d ? toBookItem(d) : null;
}

// Open Library konuları serbest metin ve İngilizce: bilinen türleri Türkçeye çevir, gürültüyü at.
const SUBJECTS_TR: [RegExp, string][] = [
  [/^science fiction/i, "Bilim Kurgu"],
  [/^fantasy/i, "Fantastik"],
  [/^romance|love stories/i, "Romantik"],
  [/^mystery|detective/i, "Polisiye"],
  [/^thriller|suspense/i, "Gerilim"],
  [/^horror/i, "Korku"],
  [/^historical fiction/i, "Tarihi Kurgu"],
  [/^history/i, "Tarih"],
  [/^biograph/i, "Biyografi"],
  [/^poetry/i, "Şiir"],
  [/^philosophy/i, "Felsefe"],
  [/^psycholog/i, "Psikoloji"],
  [/^children|juvenile/i, "Çocuk"],
  [/^young adult/i, "Gençlik"],
  [/^classic/i, "Klasik"],
  [/^dystopia/i, "Distopya"],
  [/^adventure/i, "Macera"],
  [/^humou?r/i, "Mizah"],
  [/^self-help/i, "Kişisel Gelişim"],
  [/^fiction$/i, "Roman"],
];

function subjectsTr(subjects: string[]): string[] {
  const out: string[] = [];
  for (const s of subjects) {
    const hit = SUBJECTS_TR.find(([re]) => re.test(s.trim()));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  return out.slice(0, 4);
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
    subjects: subjectsTr(work?.subjects ?? []),
    voteAverage: ratings?.summary?.average ? Math.round(ratings.summary.average * 20) / 10 : null,
  };
}

/** Gece işi book-details için: eserin konularından tür ve Open Library puanı (5 üzerinden → 10'luk). */
export interface WorkEnrichment {
  genres: string[];
  voteAverage: number | null;
  voteCount: number;
}

export function parseWorkEnrichment(
  work: { subjects?: string[] } | null,
  ratings: { summary?: { average?: number; count?: number } } | null,
): WorkEnrichment {
  const avg = ratings?.summary?.average;
  const count = ratings?.summary?.count ?? 0;
  return {
    genres: subjectGenres(work?.subjects),
    voteAverage: avg && count > 0 ? Math.round(avg * 20) / 10 : null,
    voteCount: count,
  };
}

export async function getWorkEnrichment(workId: string): Promise<WorkEnrichment | null> {
  const get = (path: string) =>
    fetch(`${BASE}/works/${workId}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) }).then((r) =>
      r.ok ? r.json() : null,
    );
  const work = await get(".json");
  if (!work) return null;
  const ratings = await get("/ratings.json").catch(() => null);
  return parseWorkEnrichment(work, ratings);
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

// ---------------------------------------------------------------------------
// Yazarlar

export interface AuthorResult {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  knownFor: string | null;
  score: number;
}

export async function searchOpenLibraryAuthors(query: string): Promise<AuthorResult[]> {
  const url = new URL(`${BASE}/search/authors.json`);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "5");
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openlibrary", res);
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  const { docs } = (await res.json()) as {
    docs: { key: string; name: string; work_count?: number; top_work?: string }[];
  };
  return (
    docs
      // Bozuk (birden çok yazar birleşmiş, tek kelimelik) kayıtları ve az eserli yazarları atla.
      .filter(
        (a) =>
          (a.work_count ?? 0) >= 15 &&
          !a.name.includes(",") &&
          a.name.trim().split(/\s+/).length >= 2 &&
          nameMatchScore(a.name, query) > 0,
      )
      .slice(0, 2)
      .map((a) => ({
        id: `ol:${a.key}`,
        name: a.name,
        role: L("Yazar", "Author"),
        photoUrl: `https://covers.openlibrary.org/a/olid/${a.key}-M.jpg?default=false`,
        knownFor: a.top_work ?? null,
        score: nameMatchScore(a.name, query) + Math.log10((a.work_count ?? 0) * 10 + 1),
      }))
  );
}

export interface AuthorDetail {
  name: string;
  bio: string | null;
  born: string | null;
  photoUrl: string | null;
  books: CatalogItem[];
}

export async function getOpenLibraryAuthor(authorId: string): Promise<AuthorDetail> {
  const worksUrl = new URL(`${BASE}/search.json`);
  worksUrl.searchParams.set("author_key", authorId);
  worksUrl.searchParams.set("sort", "editions");
  worksUrl.searchParams.set("lang", olLang());
  worksUrl.searchParams.set("limit", "80");
  worksUrl.searchParams.set("fields", DOC_FIELDS);

  const [author, works] = await Promise.all([
    fetch(`${BASE}/authors/${authorId}.json`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) }).then(
      (r) =>
        r.ok
          ? (r.json() as Promise<{
              name: string;
              bio?: string | { value: string };
              birth_date?: string;
              death_date?: string;
              photos?: number[];
            }>)
          : null,
    ),
    fetch(worksUrl, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) }).then((r) =>
      r.ok ? (r.json() as Promise<{ docs: OlDoc[] }>) : { docs: [] },
    ),
  ]);
  if (!author) throw new Error("Yazar bulunamadı");

  const bio = typeof author.bio === "string" ? author.bio : author.bio?.value;
  const photo = author.photos?.find((p) => p > 0);
  return {
    name: author.name,
    bio: bio?.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim() || null,
    born: [author.birth_date, author.death_date].filter(Boolean).join(" – ") || null,
    photoUrl: photo ? `${COVERS}/${photo}-M.jpg` : null,
    books: await improveEditions(works.docs).then(() => dedupeBooks(works.docs).map(toBookItem)),
  };
}

/** Open Library'de bu hafta en çok ilgi görenler. */
/** Gündemdeki kitaplarda son kaç yılın kitapları öne alınır. */
export const RECENT_BOOK_YEARS = 10;

/**
 * Open Library'nin haftalık listesi çoğunlukla on yıllardır okunan klasiklerle dolu (1936, 1937, 1998…). Son
 * {@link RECENT_BOOK_YEARS} yılın kitapları sıralarını koruyarak öne alınır; yer kalırsa eskiler eklenir.
 */
export function preferRecentBooks<T extends { first_publish_year?: number }>(
  works: T[],
  limit: number,
  now = new Date(),
): T[] {
  const since = now.getFullYear() - RECENT_BOOK_YEARS;
  const recent = works.filter((w) => (w.first_publish_year ?? 0) >= since);
  const older = works.filter((w) => (w.first_publish_year ?? 0) < since);
  return [...recent, ...older].slice(0, limit);
}

export async function openLibraryTrending(): Promise<CatalogItem[]> {
  // Yeni kitaplardan yeterince bulmak için geniş liste istenir (60'ta 2016 ve sonrası ~23 kitap).
  const res = await fetch(`${BASE}/trending/weekly.json?limit=60`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  await providerAlert("openlibrary", res);
  if (!res.ok) throw new Error(`Open Library hatası: ${res.status}`);
  const { works } = (await res.json()) as {
    works: {
      key: string;
      title: string;
      author_name?: string[];
      author_key?: string[];
      first_publish_year?: number;
      cover_i?: number;
      edition_count?: number;
    }[];
  };
  return preferRecentBooks(dedupeBooks(works.filter((w) => w.cover_i)), 15).map(toBookItem);
}

/**
 * Open Library baskı tarihini ISO güne çevirir: "2027-03-05", "2027/03/05", "Mar 05, 2027", "March 5, 2027".
 * Yalnızca gün içeren tarihler (yıl ya da ay tek başına çıkış günü sayılmaz); tanınmazsa null.
 */
export function parsePublishDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(s);
  if (m) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const mi = months.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  return null;
}

/**
 * Kitabın gelecekteki en yakın çıkış günü (takvim): başlık + yazar eşleşen eserlerin baskı tarihlerinden.
 * Ön siparişteki yeni kitaplar Open Library'de her zaman olmayabilir; bulunamazsa null (takvim kitapsız devam eder).
 */
export async function upcomingBookDate(title: string, author: string | null, today: string): Promise<string | null> {
  const url = new URL(`${BASE}/search.json`);
  url.searchParams.set("title", title);
  if (author) url.searchParams.set("author", author);
  url.searchParams.set("fields", "key,title,author_name,publish_date");
  url.searchParams.set("limit", "10");
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  await providerAlert("openlibrary", res);
  if (!res.ok) return null;
  const { docs = [] } = (await res.json()) as {
    docs?: { title?: string; author_name?: string[]; publish_date?: string[] }[];
  };
  const want = normalize(title);
  const surname = author ? (normalize(author).split(" ").pop() ?? "") : "";
  const dates = docs
    .filter((d) => d.title && normalize(d.title).startsWith(want))
    .filter((d) => !surname || (d.author_name ?? []).some((a) => normalize(a).includes(surname)))
    .flatMap((d) => (d.publish_date ?? []).map(parsePublishDate))
    .filter((d): d is string => !!d && d >= today)
    .sort();
  return dates[0] ?? null;
}

/**
 * Katalogdaki kitap kaydı → arama sonucu (Open Library geç kalınca yedek arama). Kayıtlı ad Türkçe baskının adı
 * olabilir: ad ve kapak istek diline göre (localMedia); puan kayıtlı ad, gösterilen ad ve eser adının en iyisi.
 */
export function cachedBookResult(
  m: {
    title: string;
    original_title: string | null;
    year: number | null;
    poster_url: string | null;
    genres: string[] | null;
    metadata: Record<string, unknown> | null;
  },
  query: string,
): { item: CatalogItem; score: number } {
  const meta = m.metadata ?? {};
  const votes = typeof meta.vote_count === "number" ? meta.vote_count : 0;
  const local = localMedia({ title: m.title, poster_url: m.poster_url, metadata: meta });
  const workTitle = typeof meta.work_title === "string" ? meta.work_title : null;
  return {
    item: {
      external_id: "",
      type: "book",
      title: local.title,
      original_title: m.original_title,
      year: m.year,
      poster_url: local.posterUrl,
      genres: m.genres ?? [],
      metadata: meta,
    },
    score: titleMatchScore([m.title, local.title, workTitle, m.original_title], query) + Math.log10(votes + 1),
  };
}
