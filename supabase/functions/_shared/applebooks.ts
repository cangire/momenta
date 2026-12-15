// Apple Books (iTunes Search API): Open Library'de türü / kapağı olmayan kitaplar için yedek kaynak (gece işi
// book-details, "apple" adımı). Şartlar: docs/third-party-terms.md → Apple. Yalnızca tür ve kapak alınır; Apple'ın
// verdiği kapak adresi kullanılır, kopyalanmaz. iTunes Search dakikada ~20 istek istiyor: çağıran aralıklı çağırır.

import { providerAlert } from "./provider-alert.ts";

export interface AppleBook {
  trackName?: string;
  artistName?: string;
  genres?: string[];
  artworkUrl100?: string;
}

// Apple Books tür adları İngilizce ("Sci-Fi & Fantasy", "Mysteries & Thrillers", "Biographies & Memoirs"):
// Türkçe türlere eşlenir; en fazla 3. Sıra önemli: özel türler önce, genel "Roman" en sonda.
const APPLE_GENRES: [RegExp, string][] = [
  [/sci-fi|science fiction/i, "Bilim Kurgu"],
  [/fantasy/i, "Fantastik"],
  [/myster|detective|crime/i, "Polisiye"],
  [/thriller|suspense/i, "Gerilim"],
  [/horror/i, "Korku"],
  [/romance/i, "Romantik"],
  [/military|\bwar\b/i, "Savaş"],
  [/histor/i, "Tarih"],
  [/biograph|memoir/i, "Biyografi"],
  [/philosoph/i, "Felsefe"],
  [/poetry/i, "Şiir"],
  [/young adult|teen/i, "Gençlik"],
  [/children|kids/i, "Çocuk"],
  [/humor|comed/i, "Mizah"],
  [/psycholog/i, "Psikoloji"],
  [/self-improvement|self-help/i, "Kişisel Gelişim"],
  [/business|economics|finance/i, "Ekonomi"],
  [/religion|spiritual/i, "Din"],
  // "Social Science" bilim sayılmaz.
  [/science & nature|^science$|^nature$/i, "Bilim"],
  [/sports|soccer|football/i, "Spor"],
  [/^music/i, "Müzik"],
  [/^film|movies/i, "Sinema"],
  [/travel/i, "Seyahat"],
  [/health/i, "Sağlık"],
  [/classic/i, "Klasik"],
  [/adventure/i, "Macera"],
  [/arts|photography|design/i, "Sanat"],
  [/cookbook|cooking|food/i, "Yemek"],
  [/drama|plays/i, "Oyun / Drama"],
  // "Nonfiction" roman değil (\b: "nonfiction" içindeki "fiction" eşlenmez).
  [/\bfiction|literature/i, "Roman"],
];

export function appleBookGenres(genres: string[] | undefined): string[] {
  const names = (genres ?? []).filter((g) => g !== "Books");
  const out: string[] = [];
  for (const [re, genre] of APPLE_GENRES) {
    if (out.length >= 3) break;
    if (!out.includes(genre) && names.some((g) => re.test(g))) out.push(genre);
  }
  return out;
}

const norm = (s: string | undefined | null) =>
  (s ?? "")
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]/gu, "");

/** Soyadının ilk 5 harfi (Dostoyevsky / Dostoyevski, Golden / Golden gibi yazım farklarına dayanıklı). */
const surnameKey = (author: string) => norm(author.trim().split(/\s+/).pop()).slice(0, 5);

/**
 * Arama sonucundan bizim kitabımıza uyanı seç: başlığın ilk 8 harfi Apple başlığında geçmeli; yazar biliniyorsa
 * soyadı da tutmalı (aynı adlı başka kitabı almamak için).
 */
export function pickAppleBook(results: AppleBook[], title: string, author: string | null): AppleBook | null {
  const t = norm(title).slice(0, 8);
  if (t.length < 4) return null;
  const a = author ? surnameKey(author) : "";
  return (
    results.find((r) => norm(r.trackName).includes(t) && (!a || norm(r.artistName).includes(a))) ?? null
  );
}

/** Apple kapağı büyük boyutta (100x100 → 600x600). */
export const appleCover = (url: string | undefined) =>
  url && /^https:\/\//.test(url) ? url.replace(/\/\d+x\d+bb\./, "/600x600bb.") : null;

export async function searchAppleBooks(query: string, country: "tr" | "us"): Promise<AppleBook[]> {
  const url = `https://itunes.apple.com/search?media=ebook&entity=ebook&limit=10&country=${country}&term=${
    encodeURIComponent(query)
  }`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  await providerAlert("itunes", res);
  if (!res.ok) throw new Error(`iTunes hatası: ${res.status}`);
  return ((await res.json()) as { results?: AppleBook[] }).results ?? [];
}

export interface AppleBookInfo {
  genres: string[];
  poster: string | null;
}

/** Önce Türkiye mağazası, bulunamazsa ABD. `pause` iki istek arasında beklenir (hız sınırı). */
export async function findAppleBook(
  title: string,
  author: string | null,
  pause: () => Promise<void>,
): Promise<AppleBookInfo | null> {
  const query = `${title} ${author ?? ""}`.trim();
  for (const country of ["tr", "us"] as const) {
    const hit = pickAppleBook(await searchAppleBooks(query, country), title, author);
    if (hit) return { genres: appleBookGenres(hit.genres), poster: appleCover(hit.artworkUrl100) };
    if (country === "tr") await pause();
  }
  return null;
}
