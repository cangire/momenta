// Çok bilinen eserler için hazır Momo cümleleri (momo-seed.json): yapay zekâya gidilmeden momo_lines'a konur.
// Eser adıyla eşleşir; cümleler ada ve türe dayandığı için aynı adlı başka bir eserde de sorun çıkarmaz.
// Hüzünlü eserlerin hepsi (calm) türüne bakılmadan aynı sakin cümleleri alır, hiçbirinde şaka yok.
import seed from "./momo-seed.json" with { type: "json" };
import type { Lang } from "./i18n.ts";

type Lines = Record<Lang, string[]>;
/** Sezon numarası → o sezonun sonu için iki cümle. */
type Seasons = Record<string, Lines>;
type Work = Lines & { seasons?: Seasons };
interface Media {
  type: string;
  title: string;
  original_title?: string | null;
  metadata?: Record<string, unknown> | null;
}

/** Büyük harf, aksan, noktalama ve parantez içi ("(Remastered)") farkı eşleşmeyi bozmasın. */
export function titleKey(title: string): string {
  return title
    .replace(/\([^)]*\)/g, " ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Devam filmi, sezon ve bölüm eki olmadan: "Toy Story 5", "Örümcek-Adam: Yepyeni Bir Gün", "Frieren Season 2". */
function baseKey(title: string): string {
  return titleKey(title.split(/: | [-–—] /)[0])
    .replace(/ (season|part|sezon|kisim|bolum) \w+$| \d+(st|nd|rd|th)? season$| \d+ sezon$/, "")
    .replace(/ (\d{1,4}|ii|iii|iv|v|vi)$/, "");
}

/** Anime, manga ve novel aynı eserin biçimleri: cümleler ortak. */
const group = (type: string) => (type === "manga" || type === "novel" ? "anime" : type);

const calm = new Set(seed.calm.titles.map(titleKey));
const works = new Map<string, Work>();
/** Eki atılmış adla: listedeki "EA SPORTS FC 27", gelecek yılın oyununu da tutsun. */
const series = new Map<string, Work>();
for (const w of seed.works as (Work & { type: string; titles: string[] })[])
  for (const t of w.titles) {
    works.set(`${group(w.type)}|${titleKey(t)}`, w);
    series.set(`${group(w.type)}|${baseKey(t)}`, w);
  }

/** Türkçe, İngilizce ve orijinal adların hepsine bakılır. */
function titlesOf(media: Media): string[] {
  const meta = media.metadata ?? {};
  const en = (meta.en ?? {}) as Record<string, unknown>;
  return [
    media.title,
    media.original_title,
    meta.local_title,
    meta.work_title,
    meta.orig_title,
    en.title,
    en.local_title,
  ].filter((t): t is string => typeof t === "string");
}

/** Eserin listedeki kaydı; yoksa null. */
function findWork(media: Media): Work | null {
  const titles = titlesOf(media);
  // Önce tam ad: kendi kaydı olan devam eseri (ör. hüzünlü olan) serinin cümlesini almasın.
  for (const [map, keyOf] of [
    [works, titleKey],
    [series, baseKey],
  ] as const) {
    const keys = titles.map(keyOf);
    if (keys.some((k) => calm.has(k))) return seed.calm;
    const found = keys.map((k) => map.get(`${group(media.type)}|${k}`)).find(Boolean);
    if (found) return found;
  }
  return null;
}

/** Eserin genel hazır cümleleri (başlama, bitirme); listede yoksa null. */
export const seedLines = (media: Media, lang: Lang): string[] | null => findWork(media)?.[lang] ?? null;

/** Animede her sezon ayrı eser: "Season 2", "2nd Season", "2. Sezon", "3". Sayı yoksa 1. */
function titleSeason(media: Media): number {
  if (media.type !== "anime") return 1;
  for (const t of titlesOf(media)) {
    const m = titleKey(t).match(/(?:season|sezon) (\d{1,2})$|(\d{1,2})(?:st|nd|rd|th)? (?:season|sezon)$| (\d)$/);
    if (m) return Number(m[1] ?? m[2] ?? m[3]);
  }
  return 1;
}

/**
 * Bu an için hazır cümleler. Sezon sonunda o sezonun kendi ikilisi; yazılmamışsa (çok uzun dizi, hüzünlü eser) ortak
 * listeden sıradaki ikili. Animenin 2. ve sonraki sezonu ayrı eser olduğu için bitirince de sezonun ikilisi gelir.
 */
export function readyLines(media: Media, lang: Lang, ask: { kind: string; season: number }): string[] | null {
  const work = findWork(media);
  if (!work) return null;
  const own = titleSeason(media);
  const season = Math.max(ask.season, own > 1 && ask.kind === "completed" ? own : ask.season && own);
  if (!season) return work[lang];
  const exact = work === seed.calm ? undefined : work.seasons?.[season];
  if (exact) return exact[lang];
  if (!ask.season) return work[lang];
  const shared: Seasons = work === seed.calm ? seed.calm.seasons : seed.seasons;
  return shared[((season - 1) % Object.keys(shared).length) + 1][lang];
}
