// Meme yapıcı için bir içeriğin kullanılabilir görselleri: TMDB sahne kareleri (film / dizi / anime),
// yoksa içeriğin kendi arka planı ve posteri. Ayrıca sahne dublajı için YouTube videoları (kesit / fragman). Görseller veritabanındaki meme kuralıyla uyumlu adreslerdir.

import { mergeMetadata } from "../_shared/metadata.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { isShort, mediaVideos, VIDEOS_VERSION } from "../_shared/media-videos.ts";
import { isSpoilerTitle, isTrailerTitle, type SceneVideo } from "../_shared/youtube.ts";
import { tmdbBackdrops, type TmdbImage, type TmdbVideo } from "../_shared/tmdb.ts";
import { withLang, L } from "../_shared/i18n.ts";

/** Reels ile aynı önbellek (metadata.reel_videos), 30 gün. */
const VIDEO_TTL_MS = 30 * 86400_000;

const UUID_RE = /^[0-9a-f-]{36}$/i;

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(db, userId, "media-images", 60, 600);
  if (limited) return limited;

  let mediaId = "";
  try {
    ({ mediaId = "" } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  if (!UUID_RE.test(mediaId)) return json({ error: L("Geçersiz içerik", "Invalid content") }, 400);

  const { data: m } = await db.from("media_items").select("type, poster_url, metadata").eq("id", mediaId).maybeSingle();
  if (!m) return json({ error: L("İçerik bulunamadı", "Content not found") }, 404);
  const meta = (m.metadata ?? {}) as Record<string, unknown>;

  let images: TmdbImage[] = [];
  const tmdbId = Number(meta.tmdb_id);
  if (Number.isFinite(tmdbId) && tmdbId > 0) {
    try {
      images = await tmdbBackdrops(meta.tmdb_type === "movie" ? "movie" : "tv", tmdbId);
    } catch (e) {
      console.error(e);
    }
  }
  const backdrop = typeof meta.backdrop_url === "string" ? meta.backdrop_url : null;
  if (backdrop && !images.some((i) => i.url === backdrop)) images.push({ url: backdrop, aspect: 16 / 9 });
  if (m.poster_url) {
    const square = m.type === "music" || m.type === "podcast";
    images.push({ url: m.poster_url, aspect: square ? 1 : 2 / 3 });
  }
  // Sahne dublajı için videolar: önce sahne kesitleri (diyalog), sonra fragman ve tanıtım.
  let videos: TmdbVideo[] = [];
  const checked = typeof meta.reel_checked_at === "string" ? Date.parse(meta.reel_checked_at) : 0;
  if (Date.now() - checked < VIDEO_TTL_MS && meta.reel_v === VIDEOS_VERSION) videos = (meta.reel_videos as TmdbVideo[] | undefined) ?? [];
  else {
    try {
      const blocked = new Set((meta.reel_blocked as string[] | undefined) ?? []);
      videos = (await mediaVideos(meta)).filter((v) => !blocked.has(v.key));
      await mergeMetadata(db, mediaId, {
        reel_videos: videos,
        reel_v: VIDEOS_VERSION,
        reel_checked_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn("Videolar alınamadı", e);
    }
  }
  // Fragmanın dil sürümleri (dublaj, altyazılı, İngilizce, orijinal) ayrı seçenek olarak gelir; istemci etiketler.
  const order = { clip: 0, trailer: 1, featurette: 2 } as const;
  videos = [...videos].sort((a, b) => order[a.kind] - order[b.kind]);
  // Reels sahneleri (YouTube): kesit yapılabilsin. Spoiler olabilecekler işaretli; paylaşırken spoiler açılır.
  const blockedScenes = new Set((meta.reel_blocked as string[] | undefined) ?? []);
  const scenes = (((meta.scene_videos as { vids?: SceneVideo[] } | undefined)?.vids) ?? [])
    .filter((v) => !blockedScenes.has(v.key) && !isTrailerTitle(v.name) && !videos.some((x) => x.key === v.key))
    .slice(0, 4)
    .map((v) => ({ key: v.key, kind: "clip" as const, name: v.name, ...(isSpoilerTitle(v.name) ? { spoiler: true } : {}) }));
  // Sahnelerin kareleri (YouTube'un videonun %25 / %50 / %75'inden aldığı kareler): anlık yapılabilsin. 4:3 kareler
  // 16:9 oranla kırpılarak siyah şeritler kesilir; dikey videoların kareleri bozuk olduğu için atlanır.
  const vertical = await Promise.all(scenes.map((v) => isShort(v.key)));
  const sceneScenes = scenes.map((v, i) => (vertical[i] ? { ...v, vertical: true } : v));
  const frames = sceneScenes
    .filter((v) => !("vertical" in v))
    .flatMap((v) =>
      [1, 2, 3].map((n) => ({
        url: `https://i.ytimg.com/vi/${v.key}/hq${n}.jpg`,
        aspect: 16 / 9,
        ...(v.spoiler ? { spoiler: true } : {}),
      })),
    );
  return json({ images: [...images, ...frames], videos: [...videos, ...sceneScenes] });
}));
