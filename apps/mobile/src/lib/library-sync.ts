import type { LibraryItem } from "@momenta/shared";

import { getLocale } from "@/lib/i18n";
import { readLibraryRows, toLibraryItems } from "@/lib/library";
import { LIBRARY_SELECT, type LibraryRow } from "@/lib/library-rows";
import { supabase } from "@/lib/supabase";
import { getTitleMode } from "@/lib/title-mode";

/**
 * Kendi kütüphanem, baştan okunmadan: ilk okumadan sonra sunucuya yalnızca "ne değişti" sorulur (library_sync).
 * Bellekte tutulur, uygulama kapanınca silinir. Emin olunamayan her durumda bütünü okunur.
 */
interface Cache {
  key: string;
  rows: Map<string, LibraryRow>;
  items: LibraryItem[];
  /** Sunucu saatiyle son okuma; bir sonrakinde bundan sonrakiler sorulur. */
  at: string;
  readAt: number;
}
interface Sync {
  now: string;
  total: number;
  changed: string[];
}

/** İçeriğin kendisi (kapak, bölüm sayısı) de değişebilir: bu süreden sonra bütünü yeniden okunur. */
const MAX_AGE_MS = 6 * 3600_000;
/** Daha çok değişiklikte (içe aktarma) tek tek sormak yerine bütünü okunur. */
const MAX_CHANGED = 200;
const CHUNK = 100;

let cache: Cache | null = null;
let running: { key: string; job: Promise<LibraryItem[]> } | null = null;

/** Adlar dile ve içerik adı tercihine göre gelir: onlar değişince eldeki kullanılmaz. */
const keyOf = (userId: string) => [userId, getLocale(), getTitleMode()].join("|");

async function askSync(since: string | null): Promise<Sync | null> {
  const { data, error } = await supabase.rpc("library_sync", { p_since: since });
  return error || !data ? null : (data as Sync);
}

/** Sunucunun sırası: son güncellenen önce, aynı andakiler kimliğe göre. */
const byUpdated = (a: [string, LibraryRow], b: [string, LibraryRow]) =>
  a[1].updated_at === b[1].updated_at ? (a[0] < b[0] ? -1 : 1) : a[1].updated_at < b[1].updated_at ? 1 : -1;

function keep(key: string, rows: Map<string, LibraryRow>, at: string, readAt: number): LibraryItem[] {
  const items = toLibraryItems([...rows].sort(byUpdated).map(([, r]) => r));
  cache = { key, rows, items, at, readAt };
  return items;
}

async function readAll(userId: string, key: string, at: string | null): Promise<LibraryItem[]> {
  const rows = await readLibraryRows(userId);
  // Değişiklik sorusu yanıtsız kaldıysa saklanmaz: bir sonrakinde yine bütünü okunur.
  if (!at) return toLibraryItems(rows);
  return keep(key, new Map(rows.map((r) => [r.media_id, r])), at, Date.now());
}

async function readChanged(userId: string, ids: string[]): Promise<LibraryRow[]> {
  const chunks = Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));
  const parts = await Promise.all(
    chunks.map(async (part) => {
      const { data, error } = await supabase
        .from("user_library")
        .select(LIBRARY_SELECT)
        .eq("user_id", userId)
        .in("media_id", part)
        .returns<LibraryRow[]>();
      if (error) throw error;
      return data ?? [];
    }),
  );
  return parts.flat();
}

async function sync(userId: string, key: string): Promise<LibraryItem[]> {
  const old = cache?.key === key && Date.now() - cache.readAt < MAX_AGE_MS ? cache : null;
  const s = await askSync(old?.at ?? null);
  if (!old || !s || s.changed.length > MAX_CHANGED) return readAll(userId, key, s?.now ?? null);
  // Hiçbir şey değişmedi: aynı liste döner, ekran yeniden çizilmez.
  if (!s.changed.length && s.total === old.rows.size) {
    old.at = s.now;
    return old.items;
  }
  const rows = new Map(old.rows);
  for (const r of await readChanged(userId, s.changed)) rows.set(r.media_id, r);
  // Sayı tutmuyorsa bir şey silinmiştir: hangisi olduğu bilinmez, bütünü okunur.
  if (rows.size !== s.total) return readAll(userId, key, s.now);
  return keep(key, rows, s.now, old.readAt);
}

/** Kendi kütüphanem, en son güncellenen önce. Aynı anda gelen istekler tek okumayı paylaşır. */
export function syncLibrary(userId: string): Promise<LibraryItem[]> {
  const key = keyOf(userId);
  if (running?.key === key) return running.job;
  const job = sync(userId, key).finally(() => {
    if (running?.job === job) running = null;
  });
  running = { key, job };
  return job;
}

export function clearLibraryCache() {
  cache = null;
  running = null;
}
