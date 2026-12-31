/** Büyük / küçük harf ve aksan farkı olmadan karşılaştırma ("YÜZÜK" = "yuzuk", "I" = "ı"). */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i");

/** Kelimenin karşılaştırma hâli: noktalama ve kesmeden sonraki ek düşer ("Efendisi'nde" = "Efendisi"). */
const wordKey = (w: string) =>
  fold(w)
    .replace(/['’].*$/, "")
    .replace(/[^\p{L}\p{N}]/gu, "");

// Tamamlama bunlarla bitmez ("Harry Potter ve").
const JOINERS = new Set("ve ile and the of a an in to for de da".split(" "));
const MAX_WORDS = 6;

/** Adın seri kısmı: alt başlık atılır ("Star Wars: Episode II" → "Star Wars"). */
const stem = (title: string) => title.split(/\s*[:(|]\s*|\s+[-–]\s+/)[0].trim();

/**
 * Yazılanı tamamlayan arama ifadeleri: "yüzük" → "Yüzüklerin Efendisi", "star" → "Star Wars", "Star Fox", "Star Trek".
 * Önerilen eserlerin adlarında en az ikisinin paylaştığı baş kısımlar, en çok paylaşılandan başlayarak. Ortak ad yoksa
 * ilk eserin adı. `titles` alaka sırasında olmalı; her eser için adları (Türkçe, orijinal) bir dizi.
 */
export function searchCompletions(query: string, titles: string[][], max = 3): string[] {
  const q = fold(query.trim()).replace(/\s+/g, " ");
  if (q.length < 2) return [];
  const matches = (key: string) => ` ${key}`.includes(` ${q}`);

  // Baş kısım → kaç eserde geçiyor ve hangi yazılışlarla.
  const groups = new Map<string, { count: number; forms: Map<string, number> }>();
  let first: string | null = null;
  for (const names of titles) {
    const seen = new Set<string>();
    for (const name of names) {
      const all = stem(name).split(/\s+/);
      const words = all.slice(0, MAX_WORDS);
      const keys = words.map(wordKey);
      for (let n = 1; n <= words.length; n++) {
        const key = keys.slice(0, n).join(" ");
        if (!matches(key) || key === q || !keys[n - 1] || seen.has(key)) continue;
        // Bağlaçla biten ya da uzun addan yarım kesilen ifade önerilmez.
        if (JOINERS.has(keys[n - 1]) || (n === MAX_WORDS && all.length > n)) continue;
        seen.add(key);
        const g = groups.get(key) ?? { count: 0, forms: new Map<string, number>() };
        const form = words
          .slice(0, n)
          .join(" ")
          .replace(/[,.;]+$/, "");
        g.count++;
        g.forms.set(form, (g.forms.get(form) ?? 0) + 1);
        groups.set(key, g);
        if (n === all.length) first ??= form;
      }
    }
  }

  const shared = [...groups].filter(([, g]) => g.count >= 2);
  // Devamı neredeyse hep aynıysa kısa hâli gösterme ("Yüzüklerin" yerine "Yüzüklerin Efendisi").
  const best = shared
    .filter(([key, g]) => !shared.some(([k, o]) => k.startsWith(`${key} `) && o.count >= g.count * 0.7))
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, max)
    .map(([, g]) => [...g.forms].sort((a, b) => b[1] - a[1])[0][0]);
  return best.length > 0 ? best : first ? [first] : [];
}
