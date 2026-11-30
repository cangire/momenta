/** Kapatılan türlerin önbelleği (auth-provider profil yükleyince doldurur; hook kullanamayan yardımcılar için). */
let hiddenCache = new Set<string>();

export function setHiddenCache(types: string[] | null | undefined) {
  hiddenCache = new Set(types ?? []);
}

export const isHiddenType = (type: string) => hiddenCache.has(type);
