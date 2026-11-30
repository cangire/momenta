import AsyncStorage from "@react-native-async-storage/async-storage";

import { getLocale, t } from "@/lib/i18n";

/** Fragman dili: tr = Türkçe (dublaj / altyazılı), en = İngilizce, orig = orijinal dil (Japonca, Korece…). */
export type TrailerLang = "tr" | "en" | "orig";
export interface TrailerPrefs {
  /** Film, dizi, oyun. */
  default: TrailerLang;
  /** Anime: varsayılan orijinal + altyazı. */
  anime: TrailerLang;
}

const KEY = "momenta.trailerLang";

export function defaultTrailerPrefs(): TrailerPrefs {
  const ui: TrailerLang = getLocale() === "en" ? "en" : "tr";
  return { default: ui, anime: "orig" };
}

export async function loadTrailerPrefs(): Promise<TrailerPrefs> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  try {
    return {
      ...defaultTrailerPrefs(),
      ...(raw ? (JSON.parse(raw) as Partial<TrailerPrefs>) : {}),
    };
  } catch {
    return defaultTrailerPrefs();
  }
}

export async function saveTrailerPrefs(p: TrailerPrefs) {
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
}

export const langGroup = (lang: string | null): TrailerLang =>
  lang === "tr" ? "tr" : lang === "en" ? "en" : "orig";

/** Seçilen dildeki fragman; yoksa ilk (varsayılan) fragman. */
export function pickTrailer(
  trailers: { key: string; lang: string | null }[],
  want: TrailerLang,
): { key: string; lang: string | null } {
  return trailers.find((x) => langGroup(x.lang) === want) ?? trailers[0];
}

/** Kısa etiket: "TR", "EN", orijinalde dil kodu ("JA"). */
export const trailerLangLabel = (lang: string | null) =>
  langGroup(lang) === "orig"
    ? lang
      ? lang.toUpperCase()
      : t("reels.original")
    : langGroup(lang).toUpperCase();

/** Arayüz dilinden farklı bir dildeki fragmanda altyazı arayüz dilinde açılır (YouTube'da varsa). */
export const captionFor = (lang: string | null): string | null => {
  const ui = getLocale() === "en" ? "en" : "tr";
  return lang === ui ? null : ui;
};
