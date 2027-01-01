import { Sentry } from "@/lib/sentry";

/**
 * Görsel yükleme ölçümü: kapaklar / profil fotoğrafları ağdan 10 saniyeden geç gelirse ya da hiç gelmezse
 * Sentry'ye kısa bir uyarı yazılır. Önbellekten gelenler ölçülmez. Yalnızca görselin geldiği sunucunun adı
 * gönderilir (adres değil: profil fotoğrafı adresi kişiye bağlanabilir). Sentry dolmasın diye her sunucu için
 * oturumda bir kez, toplamda en fazla 6 kayıt.
 */
export const SLOW_IMAGE_MS = 10_000;
const MAX_REPORTS = 6;

const started = new Map<string, number>();
const reported = new Set<string>();

export function imageHost(url: string): string {
  const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1].toLowerCase() : "other";
}

function report(kind: "slow" | "failed", url: string, ms?: number) {
  const host = imageHost(url);
  const key = `${kind}:${host}`;
  if (reported.has(key) || reported.size >= MAX_REPORTS) return;
  reported.add(key);
  // captureMessage değil captureEvent: ilki uyarıya kod satırı ekliyor, Sentry de başlığı ve gruplamayı ilgisiz bir
  // satırdan yapıyordu (MOMENTA-MOBILE-3X, 3Y). Parmak izi her sunucunun uyarısını ayrı başlıkta toplar.
  Sentry.captureEvent({
    message: kind === "slow" ? `Görsel yavaş yüklendi: ${host}` : `Görsel yüklenemedi: ${host}`,
    level: "warning",
    fingerprint: ["image", kind, host],
    tags: { where: `image.${kind}`, image_host: host },
    extra: ms === undefined ? undefined : { ms, seconds: Math.round(ms / 1000) },
  });
}

export function imageLoadStarted(url: string, now = Date.now()) {
  if (!started.has(url)) started.set(url, now);
}

export function imageLoaded(url: string, cacheType: "none" | "disk" | "memory", now = Date.now()) {
  const start = started.get(url);
  started.delete(url);
  if (start === undefined || cacheType !== "none") return;
  if (now - start >= SLOW_IMAGE_MS) report("slow", url, now - start);
}

export function imageFailed(url: string) {
  const start = started.get(url);
  started.delete(url);
  report("failed", url, start === undefined ? undefined : Date.now() - start);
}

/** Yalnızca testler için. */
export function resetImagePerf() {
  started.clear();
  reported.clear();
}
