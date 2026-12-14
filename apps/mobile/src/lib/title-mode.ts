import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * İçerik adları (Ayarlar → İçerik adları). Her isteğe X-Title-Mode başlığıyla gider; sunucu (veritabanında
 * loc_title, fonksiyonlarda _shared/i18n.ts shownTitle) adı buna göre seçer. Katalog kaydı değişmez.
 * - auto: filmler orijinal adıyla (Latin alfabesindeyse), kitaplar arayüz dilindeki baskıyla.
 * - original: kitaplar da eser adıyla.
 * - local: filmler / diziler de arayüz dilindeki adıyla.
 */
export type TitleMode = "auto" | "original" | "local";

export const TITLE_MODES: TitleMode[] = ["auto", "original", "local"];

const KEY = "momenta.titleMode";
let current: TitleMode = "auto";

type Listener = (mode: TitleMode) => void;
const listeners = new Set<Listener>();

export function getTitleMode(): TitleMode {
  return current;
}

export function onTitleModeChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const isMode = (v: unknown): v is TitleMode => v === "auto" || v === "original" || v === "local";

/** Kayıtlı seçimi yükler (uygulama açılışında bir kez). */
export async function loadTitleMode(): Promise<TitleMode> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (isMode(saved)) current = saved;
  } catch {
    // yoksay: auto kalır
  }
  return current;
}

/** Ayarlar'dan seçim: kalıcı olarak saklanır; dinleyiciler (LocaleProvider) ekranları yeniden kurar. */
export async function setTitleMode(next: TitleMode): Promise<void> {
  if (next !== current) {
    current = next;
    listeners.forEach((fn) => fn(next));
  }
  try {
    await AsyncStorage.setItem(KEY, next);
  } catch {
    // yoksay
  }
}
