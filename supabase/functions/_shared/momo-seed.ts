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

const calm = new Set(seed.calm.titles.map(titleKey));
const works = new Map<string, Lines>(seed.works.flatMap((w) => w.titles.map((t) => [`${w.type}|${titleKey(t)}`, w])));

/** Eserin hazır cümleleri; listede yoksa null. Türkçe, İngilizce ve orijinal adların hepsine bakılır. */
export function seedLines(media: Media, lang: Lang): string[] | null {
  const meta = media.metadata ?? {};
  const en = (meta.en ?? {}) as Record<string, unknown>;
  const keys = [
    media.title,
    media.original_title,
    meta.local_title,
    meta.work_title,
    meta.orig_title,
    en.title,
    en.local_title,
  ]
    .filter((t): t is string => typeof t === "string")
    .map(titleKey);
  if (keys.some((k) => calm.has(k))) return seed.calm[lang];
  const key = keys.find((k) => works.has(`${media.type}|${k}`));
  return key === undefined ? null : works.get(`${media.type}|${key}`)![lang];
}
