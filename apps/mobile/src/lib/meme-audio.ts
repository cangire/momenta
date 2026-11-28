import { supabase } from "@/lib/supabase";

/** Memenin seslendirmesi (yoksa null). */
export interface MemeAudio {
  url: string;
  /** Çalma hızı (perde düzeltmesiz): 1 normal, >1 ince, <1 kalın ses. */
  rate: number;
}

// Memeler birçok farklı sorgudan geliyor (akış, içerik sayfası, sohbet...); hepsine sütun eklemek yerine ekrandaki
// memelerin sesleri tek toplu sorguyla alınır ve önbelleklenir.
const cache = new Map<string, MemeAudio | null>();
const waiting = new Map<string, ((a: MemeAudio | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const ids = [...waiting.keys()];
  const callbacks = new Map(waiting);
  waiting.clear();
  let rows: { id: string; audio_url: string | null; audio_rate: number }[] = [];
  try {
    const { data } = await supabase.from("memes").select("id, audio_url, audio_rate").in("id", ids);
    rows = data ?? [];
  } catch {
    // Ağ hatası: ses yok say (sonraki açılışta yeniden denenir).
    for (const [, cbs] of callbacks) cbs.forEach((cb) => cb(null));
    return;
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of ids) {
    const r = byId.get(id);
    const audio = r?.audio_url ? { url: r.audio_url, rate: r.audio_rate ?? 1 } : null;
    cache.set(id, audio);
    (callbacks.get(id) ?? []).forEach((cb) => cb(audio));
  }
}

export function getMemeAudio(id: string): Promise<MemeAudio | null> {
  if (cache.has(id)) return Promise.resolve(cache.get(id)!);
  return new Promise((resolve) => {
    waiting.set(id, [...(waiting.get(id) ?? []), resolve]);
    if (!timer) timer = setTimeout(flush, 60);
  });
}

/** Yeni paylaşılan memenin sesi (sorguya gerek kalmasın). */
export function primeMemeAudio(id: string, audio: MemeAudio | null) {
  cache.set(id, audio);
}

/** Seslendirmeyi memes/<userId>/ altına yükler, herkese açık adresini döner. */
export async function uploadMemeAudio(userId: string, uri: string): Promise<string> {
  const { File } = await import("expo-file-system");
  const ext = (uri.split("?")[0].split(".").pop() ?? "m4a").toLowerCase();
  const contentType = ext === "webm" ? "audio/webm" : ext === "mp3" ? "audio/mpeg" : "audio/mp4";
  const path = `${userId}/${Date.now()}-voice.${ext === "webm" || ext === "mp3" ? ext : "m4a"}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("memes");
  const { error } = await bucket.upload(path, bytes, { contentType });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}
