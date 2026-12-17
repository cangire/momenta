import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import en from "@/locales/en";
import tr from "@/locales/tr";

/**
 * Hafif çeviri katmanı. Sözlükler `src/locales/{tr,en}/*.ts`; Türkçe kaynak dildir, İngilizce aynı şekli taşımak
 * zorundadır (eksik anahtar derleme hatası verir). Dil değişince kök ağaç yeniden kurulur (bkz. LocaleProvider),
 * bu yüzden bileşenler `t()`'yi doğrudan çağırabilir; modül düzeyinde (import anında) `t()` çağırma.
 */
export type Lang = "tr" | "en";
/** Ayarlar'daki seçim: "system" cihaz diline uyar. */
export type LangPref = Lang | "system";

type Plural = { one: string; other: string };
type Leaf = string | Plural;
type Tree = { [k: string]: Leaf | Tree };

type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends Leaf ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Sözlüğün şekli (değerler: metin ya da {one, other}). İngilizce sözlük bu tiple yazılır. */
export type Shape<T> = { [K in keyof T]: T[K] extends Leaf ? Leaf : Shape<T[K]> };
export type TKey = Paths<typeof tr>;
export type TParams = Record<string, string | number | null | undefined>;

const DICTS: Record<Lang, Tree> = { tr: tr as Tree, en: en as Tree };
const PREF_KEY = "momenta.lang";

function deviceLang(): Lang {
  let code: string | undefined;
  try {
    if (Platform.OS === "web") {
      code = typeof navigator !== "undefined" ? navigator.language : undefined;
    } else if (requireOptionalNativeModule("ExpoLocalization")) {
      // Eski geliştirici derlemesinde modül yoksa doğrudan içe aktarmak uygulamayı çökertir.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Localization = require("expo-localization") as typeof import("expo-localization");
      code = Localization.getLocales()[0]?.languageCode ?? undefined;
    } else {
      code = Intl.DateTimeFormat().resolvedOptions().locale;
    }
  } catch {
    code = undefined;
  }
  // Türkçe varsayılan; yalnızca cihaz İngilizceyse İngilizce.
  return code?.toLowerCase().startsWith("en") ? "en" : "tr";
}

/**
 * Cihazın bölgesi (iki harf, ör. TR, US, DE): podcast / müzik listeleri ve bölgeye bağlı içerik için. Bilinemezse
 * dile göre tahmin (Türkçe → TR, İngilizce → US).
 */
function deviceRegion(): string | null {
  try {
    if (Platform.OS === "web") {
      const tag = typeof navigator !== "undefined" ? navigator.language : "";
      return /-([A-Za-z]{2})$/.exec(tag)?.[1]?.toUpperCase() ?? null;
    }
    if (requireOptionalNativeModule("ExpoLocalization")) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Localization = require("expo-localization") as typeof import("expo-localization");
      return Localization.getLocales()[0]?.regionCode?.toUpperCase() ?? null;
    }
    return /-([A-Za-z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1]?.toUpperCase() ?? null;
  } catch {
    return null;
  }
}

const region = deviceRegion();

export function getRegion(): string {
  return region && /^[A-Z]{2}$/.test(region) ? region : current === "en" ? "US" : "TR";
}

let current: Lang = deviceLang();
let pref: LangPref = "system";

export function getLocale(): Lang {
  return current;
}

export function getLangPref(): LangPref {
  return pref;
}

/** Tarih / sayı biçimleri için BCP-47 etiketi. */
export function dateLocale(): string {
  return current === "en" ? "en-US" : "tr-TR";
}

const TURKISH_LETTERS = /[ğĞşŞıİçÇöÖüÜ]/;
const ENGLISH_WORDS = new Set(
  "the a an and or of to in on at for with my me you your i is are was be when what this that it not no".split(" "),
);

/**
 * Meme yazısını büyük harfe çevir. Uygulama Türkçeyken İngilizce yazı da Türkçe kuralla büyütülüyordu
 * ("me in the morning" → "ME İN THE MORNİNG"). Yazı İngilizceye benziyorsa (Türkçe harf yok, yaygın İngilizce kelime
 * var) İngilizce kuralla; değilse uygulamanın diliyle ("istanbul" → "İSTANBUL").
 */
export function memeUpper(text: string): string {
  const english =
    !TURKISH_LETTERS.test(text) &&
    text
      .toLowerCase()
      .split(/[^a-z']+/)
      .some((w) => ENGLISH_WORDS.has(w));
  return text.toLocaleUpperCase(english ? "en-US" : dateLocale());
}

/** Sayıyı seçili dile göre biçimler (1.234 / 1,234). */
export function formatNumber(n: number, opts?: Intl.NumberFormatOptions): string {
  return n.toLocaleString(dateLocale(), opts);
}

/** Tarihi seçili dile göre biçimler. */
export function formatDate(d: Date | string, opts?: Intl.DateTimeFormatOptions): string {
  return (typeof d === "string" ? new Date(d) : d).toLocaleDateString(dateLocale(), opts);
}

export function formatTime(d: Date | string, opts?: Intl.DateTimeFormatOptions): string {
  return (typeof d === "string" ? new Date(d) : d).toLocaleTimeString(dateLocale(), opts);
}

function lookup(dict: Tree, key: string): Leaf | undefined {
  let node: Leaf | Tree | undefined = dict;
  for (const part of key.split(".")) {
    if (!node || typeof node === "string") return undefined;
    node = (node as Tree)[part];
  }
  if (node && typeof node === "object" && !("one" in node && "other" in node)) return undefined;
  return node as Leaf | undefined;
}

/**
 * Çeviri: `t("settings.signOut")`, değişkenle `t("feed.likedBy", { name })` → "{name}" yerine konur.
 * `{ one, other }` değerlerinde `count` parametresine göre tekil / çoğul seçilir.
 */
export function t(key: TKey, params?: TParams): string {
  const leaf = lookup(DICTS[current], key) ?? lookup(DICTS.tr, key);
  if (leaf === undefined) return key;
  let text = typeof leaf === "string" ? leaf : Number(params?.count) === 1 ? leaf.one : leaf.other;
  if (params) {
    text = text.replace(/\{(\w+)\}/g, (m, name: string) => {
      const v = params[name];
      return v === undefined || v === null ? m : String(v);
    });
  }
  return text;
}

/**
 * Veritabanı (SQL `raise exception`) mesajları Türkçe gelir; İngilizcede bilinenleri genel karşılığıyla değiştirir.
 * Edge function mesajları zaten Accept-Language'e göre gelir.
 */
export function serverMessage(msg: string): string {
  if (current !== "en" || !/[ğüşıöçĞÜŞİÖÇ]/.test(msg)) return msg;
  if (/sınır/.test(msg)) return t("common.dailyLimit");
  return msg;
}

type Listener = (lang: Lang) => void;
const listeners = new Set<Listener>();

export function onLocaleChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function apply(next: LangPref) {
  pref = next;
  const lang = next === "system" ? deviceLang() : next;
  if (lang !== current) {
    current = lang;
    listeners.forEach((fn) => fn(lang));
  }
}

/** Kayıtlı seçimi yükler (uygulama açılışında bir kez). */
export async function loadLangPref(): Promise<Lang> {
  try {
    const saved = await AsyncStorage.getItem(PREF_KEY);
    if (saved === "tr" || saved === "en" || saved === "system") apply(saved);
  } catch {
    // yoksay: cihaz dili kalır
  }
  return current;
}

/** Ayarlar'dan dil seçimi: kalıcı olarak saklanır ve arayüz yeniden kurulur. */
export async function setLangPref(next: LangPref): Promise<void> {
  apply(next);
  try {
    await AsyncStorage.setItem(PREF_KEY, next);
  } catch {
    // yoksay
  }
}
