// iTunes Search API anahtarsızdır ve IP başına dakikada ~20 isteğe izin verir; aşınca 403 döner. Bu yüzden iTunes'ta
// 403 / 429 "erişim kesildi" değil "istek sınırı" sayılır: aramalar bir dakika ara verir (bütün fonksiyon örnekleri
// home_cache'ten öğrenir), o sırada eski önbellek ya da kendi kataloğumuz kullanılır. Aramalar önbelleklidir.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { adminClient } from "./http.ts";
import { captureError } from "./sentry.ts";

export const ITUNES_PAUSE_MS = 60_000;
/** Ara verme kaydı veritabanından en sık bu aralıkla okunur. */
const PAUSE_CHECK_MS = 5_000;
const PAUSE_KEY = "itunes:pause";

export class ItunesPausedError extends Error {
  constructor() {
    super("iTunes istek sınırı: aramalara kısa ara verildi");
  }
}

let pausedUntil = 0;
let checkedAt = 0;
let reportedDay = "";
const inflight = new Map<string, Promise<unknown>>();

/** Testler için. */
export function resetItunesGate() {
  pausedUntil = 0;
  checkedAt = 0;
  reportedDay = "";
  inflight.clear();
}

/** Yanıt istek sınırına takıldıysa ara ver ve kaydet. Kayıt hatası asıl isteği bozmaz. */
export async function noteItunesLimit(res: Response, db?: SupabaseClient | null) {
  if (res.status !== 403 && res.status !== 429) return;
  pausedUntil = Date.now() + ITUNES_PAUSE_MS;
  const day = new Date().toISOString().slice(0, 10);
  if (reportedDay !== day) {
    reportedDay = day;
    captureError(new Error(`iTunes istek sınırı (${res.status}): aramalara 1 dk ara verildi`), "provider:itunes");
  }
  try {
    const c = db ?? adminClient();
    await Promise.all([
      c.from("home_cache").upsert({ key: PAUSE_KEY, payload: { v: res.status }, updated_at: new Date().toISOString() }),
      // 429 = istek sınırı: yöneticiye "anahtar iptal" yerine sınır bildirimi gider.
      c.rpc("record_provider_failure", { p_provider: "itunes", p_status: 429 }),
    ]);
  } catch (e) {
    console.warn("iTunes sınırı kaydedilemedi", e);
  }
}

async function paused(db: SupabaseClient | null): Promise<boolean> {
  const now = Date.now();
  if (now < pausedUntil) return true;
  if (!db || now - checkedAt < PAUSE_CHECK_MS) return false;
  checkedAt = now;
  const { data } = await db.from("home_cache").select("updated_at").eq("key", PAUSE_KEY).maybeSingle();
  if (data) pausedUntil = Math.max(pausedUntil, Date.parse(data.updated_at) + ITUNES_PAUSE_MS);
  return now < pausedUntil;
}

/** Arama isteği: ara verilmişse hiç gönderilmez. */
export async function itunesSearch<T>(db: SupabaseClient | null, url: string, timeoutMs = 6000): Promise<T> {
  if (await paused(db)) throw new ItunesPausedError();
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  await noteItunesLimit(res, db);
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`iTunes hatası: ${res.status}`);
  }
  return (await res.json()) as T;
}

/**
 * Önbellekli arama. Aynı anda aynı anahtarla gelenler tek isteği paylaşır; iTunes yanıt vermezse eski kayıt varsa o
 * kullanılır.
 */
export function cachedSearch<T>(
  db: SupabaseClient | null,
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const k = key.slice(0, 200);
  const running = inflight.get(k);
  if (running) return running as Promise<T>;
  const p = (async () => {
    if (!db) return await load();
    const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", k).maybeSingle();
    if (hit && Date.now() - Date.parse(hit.updated_at) < ttlMs) return (hit.payload as { v: T }).v;
    try {
      const v = await load();
      await db.from("home_cache").upsert({ key: k, payload: { v }, updated_at: new Date().toISOString() });
      return v;
    } catch (e) {
      if (hit) return (hit.payload as { v: T }).v;
      throw e;
    }
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}
