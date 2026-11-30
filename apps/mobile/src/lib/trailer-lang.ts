import AsyncStorage from "@react-native-async-storage/async-storage";

import { getLocale, t } from "@/lib/i18n";

/**
 * Fragman dili: tr_dub = Türkçe dublaj, tr_sub = Türkçe altyazılı, tr = Türkçe (hangisi olduğu bilinmiyor),
 * en = İngilizce, orig = orijinal dil (Japonca, Korece…).
 */
export type TrailerLang = "tr" | "tr_dub" | "tr_sub" | "en" | "orig";
export type TrailerOption = {
  key: string;
  lang: string | null;
  variant?: "dub" | "sub" | null;
  vertical?: boolean;
};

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

export const trailerGroup = (
  o: Pick<TrailerOption, "lang" | "variant">,
): TrailerLang =>
  o.lang === "tr"
    ? o.variant === "dub"
      ? "tr_dub"
      : o.variant === "sub"
        ? "tr_sub"
        : "tr"
    : o.lang === "en"
      ? "en"
      : "orig";

/** Seçilen dildeki fragman; Türkçe istenip o tür yoksa başka bir Türkçe sürüm; o da yoksa ilk (varsayılan). */
export function pickTrailer(
  trailers: TrailerOption[],
  want: TrailerLang,
): TrailerOption {
  return (
    trailers.find((x) => trailerGroup(x) === want) ??
    (want.startsWith("tr")
      ? trailers.find((x) => x.lang === "tr")
      : undefined) ??
    trailers[0]
  );
}

/** Düğme etiketi: "Dublaj", "Altyazılı", "Türkçe", "İngilizce", orijinalde dil kodu ("JA"). */
export function trailerLangLabel(o: TrailerOption | null): string {
  if (!o) return "";
  const g = trailerGroup(o);
  if (g === "tr_dub") return t("reels.dubbed");
  if (g === "tr_sub") return t("reels.subtitled");
  if (g === "tr") return t("reels.turkish");
  if (g === "en") return t("reels.english");
  return o.lang ? o.lang.toUpperCase() : t("reels.original");
}

/** Arayüz dilinden farklı bir dildeki fragmanda altyazı arayüz dilinde açılır (YouTube'da varsa). */
export const captionFor = (lang: string | null): string | null => {
  const ui = getLocale() === "en" ? "en" : "tr";
  return lang === ui ? null : ui;
};
