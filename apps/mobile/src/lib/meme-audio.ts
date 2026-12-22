import type { TimedOverlay } from "@/components/timed-overlays";
import { isKlipyUrl } from "@/lib/klipy";
import { parseCaptionStyle, type CaptionStyle } from "@/lib/meme-fx";
import { supabase } from "@/lib/supabase";

/** Memenin seslendirmesi ve / veya kesiti (ikisi de yoksa null). */
export interface MemeAudio {
  /** Seslendirme; yoksa kesit YouTube'un kendi sesiyle oynar. */
  url: string | null;
  /** Çalma hızı (perde düzeltmesiz): 1 normal, >1 ince, <1 kalın ses. */
  rate: number;
  /** Sahne dublajı: YouTube kesiti sessiz ve döngüde oynar, ses üstünde çalar. */
  clip?: MemeClip | null;
  /** Kesitte videonun kendi sesi açık mı (kullanıcı kapatmadıysa; seslendirmeyle birlikte de çalar). */
  clipSound?: boolean;
  /** Kendi videonu dublajla: üreticinin yüklediği video (sessiz döngüde). */
  video?: string | null;
  /** Sesin süresi (ms). */
  ms?: number | null;
  /** Zamanlı yazı / çıkartmalar (Üretici editörü). */
  overlays?: TimedOverlay[] | null;
  /** Kesit yazı şeridinin görünümü. */
  captionStyle?: CaptionStyle | null;
}

export interface MemeClip {
  youtubeId: string;
  start: number;
  end: number;
}

// Memeler birçok farklı sorgudan geliyor (akış, içerik sayfası, sohbet...); hepsine sütun eklemek yerine ekrandaki
// memelerin sesleri tek toplu sorguyla alınır ve önbelleklenir.
const cache = new Map<string, MemeAudio | null>();
/** Görselli memenin üstünde oynayan animasyonlu katmanlar (zamanlı olmayan, end = 0). */
const fxCache = new Map<string, TimedOverlay[] | null>();
/** Yazı şeridinin görünümü (kesit ve KLIPY GIF'li memeler). */
const captionCache = new Map<string, CaptionStyle | null>();
const waiting = new Map<string, ((a: MemeAudio | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const ids = [...waiting.keys()];
  const callbacks = new Map(waiting);
  waiting.clear();
  let rows: {
    id: string;
    image_url?: string | null;
    audio_url: string | null;
    audio_rate: number;
    audio_ms: number | null;
    clip_youtube_id: string | null;
    clip_start: number | null;
    clip_end: number | null;
    video_url: string | null;
    overlays?: TimedOverlay[] | null;
    clip_original_sound?: boolean;
    caption_style?: unknown;
  }[] = [];
  try {
    const base = "id, image_url, audio_url, audio_rate, audio_ms, clip_youtube_id, clip_start, clip_end, video_url";
    // Yeni sütunlar eski sunucuda yoksa onlarsız tekrar dene.
    let data: unknown = null;
    for (const cols of [", overlays, clip_original_sound, caption_style", ", overlays, clip_original_sound", ""]) {
      const res = await supabase.from("memes").select(`${base}${cols}`).in("id", ids);
      if (!res.error) {
        data = res.data;
        break;
      }
    }
    rows = (data as typeof rows | null) ?? [];
  } catch {
    // Ağ hatası: ses yok say (sonraki açılışta yeniden denenir).
    for (const [, cbs] of callbacks) cbs.forEach((cb) => cb(null));
    return;
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of ids) {
    const r = byId.get(id);
    // KLIPY GIF'i olduğu gibi gösterilir: eski paylaşımlardaki katman ve ses çizilmez / çalınmaz (KLIPY izni yok).
    const plain = isKlipyUrl(r?.image_url);
    const fx = plain ? [] : (r?.overlays ?? []).filter((o) => o.end === 0);
    fxCache.set(id, fx.length ? fx : null);
    captionCache.set(id, parseCaptionStyle(r?.caption_style));
    const audio =
      r && !plain && (r.audio_url || r.clip_youtube_id)
        ? {
            url: r.audio_url,
            rate: r.audio_rate ?? 1,
            clip:
              r.clip_youtube_id && r.clip_start != null && r.clip_end != null
                ? { youtubeId: r.clip_youtube_id, start: r.clip_start, end: r.clip_end }
                : null,
            // Seslendirmesiz kesit her zaman kendi sesiyle (eski kayıtlarda sütun false).
            clipSound: !!r.clip_original_sound || !r.audio_url,
            video: r.video_url,
            ms: r.audio_ms,
            overlays: r.overlays ?? null,
            captionStyle: parseCaptionStyle(r.caption_style),
          }
        : null;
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

/** Görselli memenin animasyonlu katmanları (yoksa null). */
export async function getMemeFx(id: string): Promise<TimedOverlay[] | null> {
  if (!fxCache.has(id)) {
    // Ses önbelleğe başka yoldan (primeMemeAudio) girdiyse katmanlar için ayrıca sor.
    if (cache.has(id)) cache.delete(id);
    await getMemeAudio(id);
  }
  return fxCache.get(id) ?? null;
}

/** Memenin yazı şeridi stili (yoksa null = varsayılan). */
export async function getMemeCaption(id: string): Promise<CaptionStyle | null> {
  if (!captionCache.has(id)) {
    if (cache.has(id)) cache.delete(id);
    await getMemeAudio(id);
  }
  return captionCache.get(id) ?? null;
}

export function primeMemeCaption(id: string, style: CaptionStyle | null) {
  captionCache.set(id, style);
}

export function primeMemeFx(id: string, fx: TimedOverlay[] | null) {
  fxCache.set(id, fx?.length ? fx : null);
}

/** Yeni paylaşılan memenin sesi (sorguya gerek kalmasın). */
export function primeMemeAudio(id: string, audio: MemeAudio | null) {
  cache.set(id, audio);
}

/** Seslendirmeyi memes/<userId>/ altına yükler, herkese açık adresini döner. */
export async function uploadMemeAudio(userId: string, uri: string): Promise<string> {
  // Başka bir memenin sesi ("Bu sesi kullan"): zaten yüklü, aynı dosya kullanılır.
  if (/^https:\/\/.+\/storage\/v1\/object\/public\/memes\//.test(uri)) return uri;
  const { File } = await import("expo-file-system");
  const ext = (uri.split("?")[0].split(".").pop() ?? "m4a").toLowerCase();
  // Kayıtlar m4a / wav (iOS) ya da webm (web); dışarıdan seçilen ses dosyaları mp3 ya da aac da olabilir.
  const TYPES: Record<string, string> = {
    webm: "audio/webm",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    aac: "audio/aac",
  };
  const contentType = TYPES[ext] ?? "audio/mp4";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-voice.${TYPES[ext] ? ext : "m4a"}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("memes");
  const { error } = await bucket.upload(path, bytes, { contentType });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}
