// Sarkaç kapakları: izin kendi (yazarların) görsellerini ve açık kaynakları kapsıyor; stok (Shutterstock) ve özel izinle
// alınanları kapsamıyor. Akış görselin kaynağını yazmaz, yazının sayfasında kapağın altındaki not yazar. Yalnızca hakkı
// nottan açıkça anlaşılan kapak gösterilir; not yoksa ya da belirsizse gösterilmez. Bkz. docs/third-party-terms.md.

const TIMEOUT_MS = 6000;

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const same = (a: string, b: string) => a.toLocaleLowerCase("tr") === b.toLocaleLowerCase("tr");

/** Görselin dosya adı, boyut eki olmadan ("a-1024x682.jpg" → "a"). */
const stem = (url: string) => (url.split("/").pop() ?? "").replace(/\.\w+$/, "").replace(/-\d+x\d+$/, "");

/** Sayfadaki kapağın altındaki not; kapak akıştaki görsel değilse ya da not yoksa null. */
export function coverCaption(page: string, image: string): string | null {
  const block = /<div class="td-post-featured-image">([\s\S]*?)<\/div>/.exec(page)?.[1];
  const name = stem(image);
  if (!block || !name || !block.includes(name)) return null;
  const caption = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(block)?.[1];
  return caption ? text(caption) || null : null;
}

/** Kapak gösterilebiliyorsa yazılacak kaynak ("Alp Akoğlu"), gösterilemiyorsa null. */
export function freeCredit(caption: string, author: string | null, image: string): string | null {
  if (/shutterstock|i-?stock|getty|alamy|adobe ?stock|depositphotos|izniyle|izni ile|©|telif/i.test(`${caption} ${image}`)) {
    return null;
  }
  // Notun tamamı bu olmalı: başka bir kaynak da anılıyorsa hakkı belirsizdir.
  const ai = /^(?:görsel:?\s*)?(gemini|chatgpt|claude|dall-?e|midjourney|yapay zek[aâ])\s+(?:ile|tarafından)\s+(?:üretildi|üretilmiştir|oluşturuldu|oluşturulmuştur)\.?\s*(?:cc0)?\.?$/i
    .exec(caption);
  if (ai) return `${ai[1]} ile üretildi`;
  const by = [...caption.matchAll(/(?:fotoğraf|görsel|çizim|illüstrasyon)\s*[:.]\s*([^).,;/|]+)/gi)].map((m) => m[1].trim());
  return author && by.length === 1 && same(by[0], author) ? author : null;
}

/** Yazının sayfası; açılmazsa null. */
async function loadPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Momenta/1.0)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/** Yazının sayfasından kapağın kaynağı; sayfa açılmazsa null (kapak gösterilmez). */
export async function pageCredit(url: string, image: string, author: string | null): Promise<string | null> {
  const page = await loadPage(url);
  const caption = page ? coverCaption(page, image) : null;
  return caption ? freeCredit(caption, author, image) : null;
}

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Sayfanın paylaşım görseli (og:image); yalnızca yayının kendi sitesindeki https görsel. */
export function shareImage(page: string, url: string): string | null {
  const meta = page.match(/<meta\b[^>]*>/gi)?.find((m) => /property=["']og:image["']/i.test(m));
  const image = meta && /content=["']([^"']+)["']/i.exec(meta)?.[1].replace(/&amp;/g, "&");
  if (!image || !/^https:\/\//.test(image) || !URL.canParse(image)) return null;
  const host = site(image);
  return host === site(url) || host.endsWith(`.${site(url)}`) ? image : null;
}

/** Akışında görsel olmayan yayının kapağı, yazının sayfasından; bulunamazsa null. */
export async function pageImage(url: string): Promise<string | null> {
  const page = await loadPage(url);
  return page ? shareImage(page, url) : null;
}
