// Kitap çıkış tarihi (Google Books, anahtarsız). Open Library çoğunlukla yayımlanmış kitapları bilir; ön siparişteki
// yeni kitapların tarihi Google Books'ta olur. Başlık + yazar eşleşen baskılardan gelecekteki en yakın tam tarih.
// Anahtarsız kota herkesle ortak ve çabuk doluyor: GOOGLE_BOOKS_API_KEY (Google Cloud, ücretsiz) tanımlıysa kullanılır.
// Kota dolarsa / hata olursa null (takvim kitapsız devam eder).
import { normalize } from "./text.ts";

interface Volume {
  volumeInfo?: { title?: string; authors?: string[]; publishedDate?: string };
}

export async function upcomingBookDate(title: string, author: string | null, today: string): Promise<string | null> {
  const q = [`intitle:${title}`, author ? `inauthor:${author}` : ""].filter(Boolean).join("+");
  const key = Deno.env.get("GOOGLE_BOOKS_API_KEY");
  const res = await fetch(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&orderBy=newest&maxResults=20&printType=books` +
      (key ? `&key=${encodeURIComponent(key)}` : ""),
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) return null;
  const { items = [] } = (await res.json()) as { items?: Volume[] };
  const want = normalize(title);
  const dates = items
    .map((v) => v.volumeInfo ?? {})
    .filter((v) => v.title && normalize(v.title).startsWith(want))
    .filter((v) => !author || (v.authors ?? []).some((a) => normalize(a).includes(normalize(author).split(" ").pop() ?? "")))
    .map((v) => v.publishedDate ?? "")
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today)
    .sort();
  return dates[0] ?? null;
}
