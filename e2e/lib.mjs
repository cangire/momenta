// Uçtan uca testlerin ortak parçaları: derlenmiş web uygulamasını sunar, tarayıcıyı açar, sayfa hatalarını toplar.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";

const DIST = process.env.E2E_DIST ?? "apps/mobile/dist";
const API = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const COMMUNITY = process.env.E2E_COMMUNITY ?? "http://127.0.0.1:54390";
// Test kayıt ekler ve değiştirir: yalnızca bu bilgisayardaki geçici Supabase'e karşı çalışır.
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API)) throw new Error(`Yalnızca yerel Supabase: ${API}`);

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
};

export async function start() {
  // web-host gibi: dosya varsa kendisi, yoksa index.html (sayfa adresleri), eksik betik 404.
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    let file = join(DIST, path);
    if (!existsSync(file) || statSync(file).isDirectory()) {
      if (/^\/(_expo|assets)\//.test(path)) return res.writeHead(404).end();
      file = join(DIST, "index.html");
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(
    process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : { channel: "chrome" },
  );
  return { base, browser, stop: () => Promise.all([browser.close(), new Promise((ok) => server.close(ok))]) };
}

export const MEDIA = {
  film: "10000000-0000-4000-8000-000000000001",
  dizi: "10000000-0000-4000-8000-000000000002",
  kitap: "10000000-0000-4000-8000-000000000003",
  oyun: "10000000-0000-4000-8000-000000000004",
};
const detail = (id, type, title, year, more = {}) => ({
  id,
  type,
  title,
  year,
  originalTitle: null,
  posterUrl: null,
  genres: ["Dram"],
  overview: "Örnek özet.",
  tagline: null,
  backdropUrl: null,
  runtimeMinutes: null,
  seasons: null,
  episodes: null,
  cast: [],
  availability: [],
  sources: [],
  ...more,
});
const DETAILS = [
  detail(MEDIA.film, "movie", "Gece Vapuru", 2026, { runtimeMinutes: 112 }),
  detail(MEDIA.dizi, "tv", "Tuzlu Rüzgâr", 2025, { seasons: 2, episodes: 16, seasonEpisodes: [8, 8] }),
  detail(MEDIA.kitap, "book", "Kızıl Dosya", 1887, { authors: ["Örnek Yazar"], pages: 200 }),
  detail(MEDIA.oyun, "game", "Minik Orman", 2025, { platforms: ["PC"] }),
];

/** Kapalı bir dış servisi isteyen sayfalar: orada "yüklenemedi" yazması beklenir. */
export const disarida = new WeakSet();

/** Yeni, temiz bir ziyaretçi. */
export async function visitor({ base, browser }) {
  const context = await browser.newContext({ baseURL: base, locale: "tr-TR", viewport: { width: 420, height: 900 } });
  context.setDefaultTimeout(15_000);
  // Yalnızca test sunucusu ve yerel Supabase: dış sitelere istek gitmesin. Dış anahtar isteyen fonksiyonlar kapalı.
  await context.route(
    (u) => !u.href.startsWith(base) && !u.href.startsWith(API) && u.protocol.startsWith("http"),
    (r) => r.abort(),
  );
  await context.route(`${API}/functions/v1/**`, async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers });
    // Yorum, gönderi, mesaj: gerçek fonksiyon (calistir.sh başlatır).
    if (r.request().url().endsWith("/community"))
      return r.fulfill({ response: await r.fetch({ url: `${COMMUNITY}/community` }) });
    const media =
      r.request().url().endsWith("/media-detail") && DETAILS.find((d) => d.id === r.request().postDataJSON()?.id);
    if (media) return r.fulfill({ headers, json: media });
    disarida.add(r.request().frame().page());
    return r.fulfill({ status: 503, headers, json: { error: "Testte kapalı" } });
  });
  return tab(context);
}

/** Aynı oturumda yeni sekme. `errors`: sayfada yakalanmamış hatalar ve veritabanının reddettiği istekler. */
export async function tab(context) {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`sayfa hatası: ${e.message}`));
  page.on("response", async (r) => {
    if (!r.url().startsWith(`${API}/rest/`) || r.status() < 400) return;
    errors.push(
      `${r.status()} ${r.request().method()} ${r.url().slice(API.length, API.length + 160)} ${(await r.text().catch(() => "")).slice(0, 200)}`,
    );
  });
  return { page, errors };
}

/** Sayfayı açar; yazı görünene ve istekler durulana kadar bekler. Boş kalan sayfada hata vermez, çağıran bakar. */
export async function open(page, path) {
  await page.goto(path);
  // Yavaş makinede uygulama çizilmeden de ağ durulur: yalnızca ağı beklemek dolu sayfayı boş gösterir.
  await page
    .waitForFunction(() => document.body.innerText.trim().length >= 10, null, { timeout: 15_000 })
    .catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
}

export async function signIn(env, name) {
  const v = await visitor(env);
  await v.page.goto("/sign-in");
  await v.page.getByTestId("terms-checkbox").click();
  await v.page.getByTestId("auth-email").fill(`${name}@ornek.test`);
  await v.page.getByTestId("auth-password").fill("ornek-sifre-2026");
  await v.page.getByTestId("auth-submit").click();
  await v.page.getByRole("tab", { name: "Kütüphane" }).waitFor();
  return v;
}
