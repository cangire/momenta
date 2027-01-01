// Çok bilinen eserler için hazır Momo cümleleri (momo-seed.json): yapay zekâya gidilmeden momo_lines'a konur.
// Eser adıyla eşleşir; cümleler ada ve türe dayandığı için aynı adlı başka bir eserde de sorun çıkarmaz.
// Hüzünlü eserlerin hepsi (calm) türüne bakılmadan aynı sakin cümleleri alır, hiçbirinde şaka yok.
import seed from "./momo-seed.json" with { type: "json" };
import type { Lang } from "./i18n.ts";

type Lines = Record<Lang, string[]>;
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
const works = new Map<string, Lines>();
/** Eki atılmış adla: listedeki "EA SPORTS FC 27", gelecek yılın oyununu da tutsun. */
const series = new Map<string, Lines>();
for (const w of seed.works)
  for (const t of w.titles) {
    works.set(`${group(w.type)}|${titleKey(t)}`, w);
    series.set(`${group(w.type)}|${baseKey(t)}`, w);
  }

/** Eserin hazır cümleleri; listede yoksa null. Türkçe, İngilizce ve orijinal adların hepsine bakılır. */
export function seedLines(media: Media, lang: Lang): string[] | null {
  const meta = media.metadata ?? {};
  const en = (meta.en ?? {}) as Record<string, unknown>;
  const titles = [
    media.title,
    media.original_title,
    meta.local_title,
    meta.work_title,
    meta.orig_title,
    en.title,
    en.local_title,
  ].filter((t): t is string => typeof t === "string");
  // Önce tam ad: kendi kaydı olan devam eseri (ör. hüzünlü olan) serinin cümlesini almasın.
  for (const [map, keyOf] of [
    [works, titleKey],
    [series, baseKey],
  ] as const) {
    const keys = titles.map(keyOf);
    if (keys.some((k) => calm.has(k))) return seed.calm[lang];
    const found = keys.map((k) => map.get(`${group(media.type)}|${k}`)).find(Boolean);
    if (found) return found[lang];
  }
  return null;
}
