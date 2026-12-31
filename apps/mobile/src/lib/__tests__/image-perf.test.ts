import { imageFailed, imageHost, imageLoaded, imageLoadStarted, resetImagePerf } from "@/lib/image-perf";

const mockCapture = jest.fn();
jest.mock("@/lib/sentry", () => ({ Sentry: { captureEvent: (...a: unknown[]) => mockCapture(...a) } }));

const flush = () => new Promise((r) => setTimeout(r, 0));
const TMDB = "https://image.tmdb.org/t/p/w342/a.jpg";

beforeEach(() => {
  mockCapture.mockClear();
  resetImagePerf();
});

it("sunucu adını adresten ayırır (yol ve sorgu gönderilmez)", () => {
  expect(imageHost("https://Image.TMDB.org/t/p/w342/a.jpg?x=1")).toBe("image.tmdb.org");
  expect(imageHost("data:image/png;base64,xx")).toBe("other");
});

it("10 saniyeden geç gelen görseli sunucusuyla yazar", async () => {
  imageLoadStarted(TMDB, 0);
  imageLoaded(TMDB, "none", 12_500);
  await flush();
  expect(mockCapture).toHaveBeenCalledWith({
    message: "Görsel yavaş yüklendi: image.tmdb.org",
    level: "warning",
    fingerprint: ["image", "slow", "image.tmdb.org"],
    tags: { where: "image.slow", image_host: "image.tmdb.org" },
    extra: { ms: 12_500, seconds: 13 },
  });
});

it("hızlı ya da önbellekten gelen görseli yazmaz", async () => {
  imageLoadStarted(TMDB, 0);
  imageLoaded(TMDB, "none", 3_000);
  imageLoadStarted(TMDB, 0);
  imageLoaded(TMDB, "disk", 60_000);
  await flush();
  expect(mockCapture).not.toHaveBeenCalled();
});

it("aynı sunucu için oturumda bir kez yazar", async () => {
  for (const u of [TMDB, "https://image.tmdb.org/t/p/w342/b.jpg"]) {
    imageLoadStarted(u, 0);
    imageLoaded(u, "none", 20_000);
  }
  await flush();
  expect(mockCapture).toHaveBeenCalledTimes(1);
});

it("yüklenemeyen görseli ayrıca yazar, toplam kayıt sınırlı", async () => {
  imageFailed("https://static.bianet.org/x.jpg");
  await flush();
  expect(mockCapture.mock.calls[0][0]).toMatchObject({
    message: "Görsel yüklenemedi: static.bianet.org",
    fingerprint: ["image", "failed", "static.bianet.org"],
  });
  for (let i = 0; i < 10; i++) imageFailed(`https://h${i}.example/x.jpg`);
  await flush();
  expect(mockCapture).toHaveBeenCalledTimes(6);
});
