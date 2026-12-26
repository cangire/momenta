// YouTube kanalları ve serileri (oynatma listeleri). Tek tek videolar takip edilmez: amaç yayıncıyı ve serilerini
// takip etmek, puanlamak, önermek.
//
// Kaynaklar:
// - YouTube Data API v3 (`YOUTUBE_API_KEY` secret'ı; yoksa arama sessizce boş döner, detay aramadaki bilgilerle açılır).
//   Kota günde 10.000 birim: `search.list` 100 birim, `channels.list` / `playlists.list` / `playlistItems.list` 1 birim.
//   Bu yüzden her aramada yalnızca @kullanıcıadı eşleşmesi (1 birim); tam YouTube araması kullanıcı isteyince ve
//   24 saat önbellekli.
// - Kanalın ücretsiz RSS'i (anahtarsız): son videolar ve takvim.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { CatalogItem } from "./tmdb.ts";
import { normalize, titleMatchScore } from "./text.ts";
import { adminClient } from "./http.ts";
import { providerAlert } from "./provider-alert.ts";

const API = "https://www.googleapis.com/youtube/v3";
const TIMEOUT_MS = 6000;
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;

export const youtubeEnabled = () => !!Deno.env.get("YOUTUBE_API_KEY");

// Günlük kota sayacı (varsayılan 10.000 birim; arama 100, diğer listelemeler 1). Eşikte yöneticiye bildirim gider.
// Sayaç hatası asıl isteği bozmaz.
async function countQuota(path: string) {
  try {
    await adminClient().rpc("add_youtube_units", { p_units: path === "search" ? 100 : 1 });
  } catch (e) {
    console.warn("youtube kota sayacı yazılamadı", e);
  }
}

async function yt<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = Deno.env.get("YOUTUBE_API_KEY");
  if (!key) throw new Error("YOUTUBE_API_KEY tanımlı değil");
  const qs = new URLSearchParams({ ...params, key });
  const res = await fetch(`${API}/${path}?${qs}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await Promise.all([providerAlert("youtube", res), countQuota(path)]);
  if (!res.ok) throw new Error(`YouTube hatası: ${res.status} ${(await res.text()).slice(0, 160)}`);
  return (await res.json()) as T;
}

type Thumbs = Partial<Record<"default" | "medium" | "high" | "standard" | "maxres", { url: string }>>;
const thumb = (t: Thumbs | undefined) => t?.high?.url ?? t?.medium?.url ?? t?.default?.url ?? null;

export interface YtChannel {
  id: string;
  snippet: {
    title: string;
    description?: string;
    customUrl?: string;
    publishedAt?: string;
    thumbnails?: Thumbs;
    country?: string;
  };
  statistics?: { subscriberCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean };
  /** Konu kategorileri: Wikipedia adresleri ("https://en.wikipedia.org/wiki/Video_game_culture"). */
  topicDetails?: { topicCategories?: string[] };
  /** Yalnızca popularChannels ister. */
  status?: { madeForKids?: boolean };
}

export interface YtPlaylist {
  id: string;
  snippet: {
    title: string;
    description?: string;
    channelId: string;
    channelTitle: string;
    publishedAt?: string;
    thumbnails?: Thumbs;
  };
  contentDetails?: { itemCount?: number };
}

const yearOf = (iso?: string) => (iso ? Number(iso.slice(0, 4)) || null : null);
const n = (v: string | undefined) => (v != null && v !== "" ? Number(v) : null);

/**
 * YouTube konu kategorisi (Wikipedia başlığı) → katalogdaki Türkçe tür adı. Liste YouTube Data API belgesinden
 * (channels.topicDetails). Bilinmeyen konu atlanır.
 */
const YT_TOPICS: Record<string, string> = {
  Music: "Müzik",
  Christian_music: "Müzik",
  Classical_music: "Klasik",
  Country_music: "Müzik",
  Electronic_music: "Elektronik",
  Hip_hop_music: "Hip-Hop",
  Independent_music: "Müzik",
  Jazz: "Caz",
  Music_of_Asia: "Müzik",
  Music_of_Latin_America: "Müzik",
  Pop_music: "Pop",
  Reggae: "Müzik",
  Rhythm_and_blues: "Müzik",
  Rock_music: "Rock",
  Soul_music: "Müzik",
  Video_game_culture: "Oyun",
  Action_game: "Aksiyon",
  "Action-adventure_game": "Macera",
  Casual_game: "Oyun",
  Music_video_game: "Oyun",
  Puzzle_video_game: "Bulmaca",
  Racing_video_game: "Yarış",
  "Role-playing_video_game": "Rol Yapma",
  Simulation_video_game: "Simülasyon",
  Sports_game: "Spor",
  Strategy_video_game: "Strateji",
  Sport: "Spor",
  American_football: "Spor",
  Association_football: "Futbol",
  Baseball: "Spor",
  Basketball: "Spor",
  Boxing: "Dövüş",
  Cricket: "Spor",
  Golf: "Spor",
  Ice_hockey: "Spor",
  Mixed_martial_arts: "Dövüş",
  Motorsport: "Otomobil",
  Professional_wrestling: "Dövüş",
  Tennis: "Spor",
  Volleyball: "Spor",
  Entertainment: "Eğlence",
  Humour: "Komedi",
  Film: "Sinema",
  Performing_arts: "Sahne Sanatları",
  Television_program: "Televizyon",
  "Lifestyle_(sociology)": "Yaşam",
  Fashion: "Moda",
  Physical_fitness: "Fitness",
  Food: "Yemek",
  Hobby: "Hobi",
  Pet: "Hayvanlar",
  Physical_attractiveness: "Güzellik",
  Technology: "Teknoloji",
  Tourism: "Seyahat",
  Vehicle: "Otomobil",
  Society: "Toplum",
  Business: "İş",
  Health: "Sağlık",
  Military: "Savaş",
  Politics: "Siyaset",
  Religion: "Din",
  Knowledge: "Bilim",
};
/** Daha özel bir konu varsa gösterilmeyen genel üst konular. */
const YT_BROAD = new Set(["Eğlence", "Yaşam", "Toplum", "Müzik", "Oyun", "Spor"]);

export function ytTopicGenres(urls: string[] | undefined): string[] {
  const names = [
    ...new Set(
      (urls ?? [])
        .map((u) => YT_TOPICS[decodeURIComponent(u.split("/wiki/")[1] ?? "")])
        .filter((x): x is string => !!x),
    ),
  ];
  const specific = names.filter((g) => !YT_BROAD.has(g));
  // "Oyun" + "Rol Yapma" → ikisi de kalsın (oyun kanalı olduğu belli olsun); diğer genel konular özel olan varken düşer.
  const keep = names.filter((g) => !YT_BROAD.has(g) || g === "Oyun" || g === "Müzik" || specific.length === 0);
  return keep.slice(0, 4);
}

export function channelItem(c: YtChannel): CatalogItem {
  const subs = c.statistics?.hiddenSubscriberCount ? null : n(c.statistics?.subscriberCount);
  const handle = c.snippet.customUrl ?? null;
  return {
    external_id: `ytc:${c.id}`,
    type: "youtube",
    title: c.snippet.title,
    original_title: handle,
    year: yearOf(c.snippet.publishedAt),
    poster_url: thumb(c.snippet.thumbnails),
    genres: ytTopicGenres(c.topicDetails?.topicCategories),
    metadata: {
      yt_kind: "channel",
      yt_channel_id: c.id,
      handle,
      subscribers: subs,
      video_count: n(c.statistics?.videoCount),
      overview: c.snippet.description?.trim() || null,
      url: handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${c.id}`,
      // Sıralama için popülerlik (abone sayısı ölçeği TMDB oylarından çok büyük).
      vote_count: subs ? Math.round(subs / 1000) : 0,
      // YouTube verisinin yaşı (Developer Policies: 30 günde yenilenir, yoksa silinir; youtube-refresh).
      yt_fetched_at: new Date().toISOString(),
      yt_unavailable: false,
    },
  };
}

export function playlistItem(p: YtPlaylist): CatalogItem {
  return {
    external_id: `ytp:${p.id}`,
    type: "youtube",
    title: p.snippet.title,
    original_title: p.snippet.channelTitle,
    year: yearOf(p.snippet.publishedAt),
    poster_url: thumb(p.snippet.thumbnails),
    genres: [],
    metadata: {
      yt_kind: "playlist",
      yt_playlist_id: p.id,
      yt_channel_id: p.snippet.channelId,
      channel_title: p.snippet.channelTitle,
      item_count: p.contentDetails?.itemCount ?? null,
      overview: p.snippet.description?.trim() || null,
      url: `https://www.youtube.com/playlist?list=${p.id}`,
      vote_count: 0,
      yt_fetched_at: new Date().toISOString(),
      yt_unavailable: false,
    },
  };
}

export async function getChannels(ids: string[]): Promise<YtChannel[]> {
  if (!ids.length) return [];
  const d = await yt<{ items?: YtChannel[] }>("channels", {
    part: "snippet,statistics,topicDetails",
    id: ids.join(","),
    maxResults: "50",
  });
  return d.items ?? [];
}

/** Eğlence, kişiler, komedi, eğitim, bilim-teknoloji, oyun, spor, gezi. Müzik, haber ve film yok. */
const POPULAR_CATEGORIES = ["24", "22", "23", "27", "28", "20", "17", "19"];
const POPULAR_MIN_SUBSCRIBERS = 300_000;

/**
 * Türkiye'de son 30 günün en çok izlenen (4-20 dk) videolarının kanalları: Türkiye'den, çocuk içeriği olmayan, büyük.
 * Kategoriler sırayla karışık. 8 arama + birkaç birim: haftada bir çağrılır (arama hakkı günde 100).
 */
export async function popularChannels(now = new Date()): Promise<CatalogItem[]> {
  const publishedAfter = new Date(now.getTime() - 30 * 86400_000).toISOString();
  const found = await Promise.allSettled(
    POPULAR_CATEGORIES.map((videoCategoryId) =>
      yt<{ items?: { snippet?: { channelId?: string } }[] }>("search", {
        part: "snippet",
        type: "video",
        order: "viewCount",
        publishedAfter,
        regionCode: "TR",
        relevanceLanguage: "tr",
        videoCategoryId,
        videoDuration: "medium",
        safeSearch: "moderate",
        maxResults: "50",
      }),
    ),
  );
  const lists = found.map((f) =>
    f.status === "fulfilled" ? (f.value.items ?? []).flatMap((v) => (v.snippet?.channelId ? [v.snippet.channelId] : [])) : [],
  );
  const ids: string[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++)
    for (const l of lists) if (i < l.length && !ids.includes(l[i])) ids.push(l[i]);
  const pages = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50));
  const details = await Promise.all(
    pages.map((p) =>
      yt<{ items?: YtChannel[] }>("channels", {
        part: "snippet,statistics,topicDetails,status",
        id: p.join(","),
        maxResults: "50",
      }),
    ),
  );
  const byId = new Map(details.flatMap((d) => d.items ?? []).map((c) => [c.id, c]));
  return ids
    .map((id) => byId.get(id))
    .filter((c): c is YtChannel => !!c && c.snippet.country === "TR" && c.status?.madeForKids !== true)
    .map(channelItem)
    .filter((c) => Number(c.metadata.subscribers ?? 0) >= POPULAR_MIN_SUBSCRIBERS);
}

export async function getPlaylists(ids: string[]): Promise<YtPlaylist[]> {
  if (!ids.length) return [];
  const d = await yt<{ items?: YtPlaylist[] }>("playlists", {
    part: "snippet,contentDetails",
    id: ids.join(","),
    maxResults: "50",
  });
  return d.items ?? [];
}

/** "Barış Özcan" → "barisozcan": @kullanıcıadı denemesi için. */
export function handleGuess(query: string): string | null {
  const h = normalize(query)
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9._-]/g, "");
  return h.length >= 3 && h.length <= 30 ? h : null;
}

export interface YoutubeSearchItem {
  item: CatalogItem;
  score: number;
}

const scoreOf = (item: CatalogItem, query: string, i = 0) =>
  titleMatchScore([item.title, item.original_title], query) +
  0.3 * Math.log10(((item.metadata.subscribers as number | null) ?? 0) / 1000 + 1) -
  i * 0.1 -
  // Yan tür: film / dizi / kitabın önüne geçmesin.
  0.5;

/** Her aramada: @kullanıcıadı ile kanal (1 birim). Bulunamazsa boş. */
export async function youtubeHandleLookup(query: string): Promise<YoutubeSearchItem[]> {
  const handle = handleGuess(query);
  if (!youtubeEnabled() || !handle) return [];
  const d = await yt<{ items?: YtChannel[] }>("channels", {
    part: "snippet,statistics,topicDetails",
    forHandle: `@${handle}`,
  });
  return (d.items ?? []).map((c) => {
    const item = channelItem(c);
    return { item, score: handleScore(item, query) };
  });
}

/** Büyük kanal sayılan abone sayısı: adı aramayla birebir aynıysa en üste çıkar. */
const BIG_CHANNEL = 100_000;

/**
 * @kullanıcıadı ile bulunan kanalın puanı. Kullanıcı adı tuttu: en az güçlü eşleşme (2).
 * Kanalın adı da aramayla birebir aynıysa ve kanal büyükse ("Hayalhanem", 3 milyon abone) aranan büyük ihtimalle
 * odur: sanatçı adı aynı olan şarkıların (4) ve dergi makalelerinin önüne geçer.
 */
export function handleScore(item: CatalogItem, query: string): number {
  const subs = (item.metadata.subscribers as number | null) ?? 0;
  if (titleMatchScore([item.title], query) === 2 && subs >= BIG_CHANNEL) return 4.5;
  return Math.max(scoreOf(item, query), 2);
}

/**
 * Tam YouTube araması (kanallar + oynatma listeleri; 100 + 2 birim). Kullanıcı "YouTube'da ara" deyince çağrılır;
 * aynı sorgu 24 saat önbellekten döner.
 */
export async function searchYoutube(db: SupabaseClient, query: string): Promise<YoutubeSearchItem[]> {
  if (!youtubeEnabled()) return [];
  const key = `yt_search:${query.toLocaleLowerCase("tr").trim()}`.slice(0, 200);
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", key).maybeSingle();
  let items: CatalogItem[];
  if (hit && Date.now() - Date.parse(hit.updated_at) < SEARCH_CACHE_MS) {
    items = (hit.payload as { items: CatalogItem[] }).items;
  } else {
    const s = await yt<{ items?: { id: { kind: string; channelId?: string; playlistId?: string } }[] }>("search", {
      part: "id",
      q: query,
      type: "channel,playlist",
      maxResults: "12",
      safeSearch: "moderate",
    });
    const ids = s.items ?? [];
    const order = ids.map((r) => r.id.channelId ?? r.id.playlistId ?? "");
    const [channels, playlists] = await Promise.all([
      getChannels(ids.flatMap((r) => (r.id.channelId ? [r.id.channelId] : []))),
      getPlaylists(ids.flatMap((r) => (r.id.playlistId ? [r.id.playlistId] : []))),
    ]);
    const byId = new Map<string, CatalogItem>([
      ...channels.map((c) => [c.id, channelItem(c)] as const),
      ...playlists.map((p) => [p.id, playlistItem(p)] as const),
    ]);
    items = order.map((id) => byId.get(id)).filter((x): x is CatalogItem => !!x);
    await db.from("home_cache").upsert({ key, payload: { items }, updated_at: new Date().toISOString() });
  }
  return items.map((item, i) => ({ item, score: scoreOf(item, query, i) + 0.5 }));
}

// ---------------------------------------------------------------------------
// RSS (anahtarsız): son videolar

export interface YtVideo {
  id: string;
  title: string;
  date: string | null;
  thumbUrl: string | null;
  position?: number;
  /** Kısa dikey video. */
  short?: boolean;
}

const xmlDecode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export function parseChannelRss(xml: string): YtVideo[] {
  return xml
    .split("<entry>")
    .slice(1)
    .map((e) => {
      const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? "";
      return {
        id,
        title: xmlDecode(e.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""),
        date: e.match(/<published>([^<]+)<\/published>/)?.[1] ?? null,
        thumbUrl:
          e.match(/<media:thumbnail url="([^"]+)"/)?.[1] ?? (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null),
        ...(e.includes("youtube.com/shorts/") ? { short: true } : {}),
      };
    })
    .filter((v) => v.id);
}

/** Kanalın son 15 videosu (RSS). */
export async function channelRecentVideos(channelId: string): Promise<YtVideo[]> {
  if (!/^UC[\w-]{22}$/.test(channelId)) throw new Error("Geçersiz kanal kimliği");
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`YouTube RSS hatası: ${res.status}`);
  return parseChannelRss(await res.text());
}

// ---------------------------------------------------------------------------
// Detay

export interface ChannelDetail {
  channel: YtChannel | null;
  playlists: YtPlaylist[];
  videos: YtVideo[];
}

/** Kanal: bilgiler + seriler (2 birim) + son videolar (RSS). Anahtar yoksa yalnızca RSS. */
export async function getChannelDetail(channelId: string): Promise<ChannelDetail> {
  const [channel, playlists, videos] = await Promise.all([
    youtubeEnabled() ? getChannels([channelId]).then((c) => c[0] ?? null) : Promise.resolve(null),
    youtubeEnabled()
      ? yt<{ items?: YtPlaylist[] }>("playlists", {
          part: "snippet,contentDetails",
          channelId,
          maxResults: "12",
        }).then((d) => (d.items ?? []).filter((p) => (p.contentDetails?.itemCount ?? 0) > 1))
      : Promise.resolve([] as YtPlaylist[]),
    channelRecentVideos(channelId).catch((e) => {
      console.warn("YouTube RSS alınamadı:", e);
      return [] as YtVideo[];
    }),
  ]);
  return { channel, playlists, videos: videos.slice(0, 12) };
}

export interface PlaylistDetail {
  playlist: YtPlaylist | null;
  channel: YtChannel | null;
  videos: YtVideo[];
}

/** Seri: bilgiler, kanal ve ilk 50 video sırasıyla (3 birim). */
export async function getPlaylistDetail(playlistId: string, channelId: string | null): Promise<PlaylistDetail> {
  if (!youtubeEnabled()) return { playlist: null, channel: null, videos: [] };
  const [playlist, items, channel] = await Promise.all([
    getPlaylists([playlistId]).then((p) => p[0] ?? null),
    yt<{
      items?: {
        snippet: {
          title: string;
          position: number;
          publishedAt?: string;
          thumbnails?: Thumbs;
          resourceId: { videoId: string };
        };
        contentDetails?: { videoPublishedAt?: string };
      }[];
    }>("playlistItems", { part: "snippet,contentDetails", playlistId, maxResults: "50" }),
    channelId ? getChannels([channelId]).then((c) => c[0] ?? null) : Promise.resolve(null),
  ]);
  const videos = (items.items ?? [])
    // Silinmiş / gizli videolar listede yer tutar ama açılamaz.
    .filter((i) => i.snippet.title !== "Deleted video" && i.snippet.title !== "Private video")
    .map((i) => ({
      id: i.snippet.resourceId.videoId,
      title: i.snippet.title,
      date: i.contentDetails?.videoPublishedAt ?? i.snippet.publishedAt ?? null,
      thumbUrl: thumb(i.snippet.thumbnails),
      position: i.snippet.position + 1,
    }));
  return { playlist, channel, videos };
}

// ---------------------------------------------------------------------------
// Reels için dizi / film sahneleri ("Gibi sahne", "Breaking Bad scene"): yalnızca gömülebilir, 20 sn – 6 dk
// arası ve başlığında yapımın adı geçen videolar, izlenmeye göre. Arama 100 birim: çağıran önbelleğe almalı.

/** Fragman / tanıtım başlıkları sahne sayılmaz (fragmanlar Reels'te zaten ayrı). */
export const isTrailerTitle = (name: string) => /fragman|trailer|teaser|tanıtım|promo/i.test(name);

/**
 * Başlığından spoiler olabileceği anlaşılan sahne (ölüm, final, sonu, ifşa…). Kesin değil: kullanıcıya "spoiler
 * içerebilir" diye gösterilir, dokununca açılır.
 */
export const isSpoilerTitle = (name: string) =>
  /spoiler|ending|finale|\bfinal\b|death|\bdies\b|\bdied\b|killed|\bkills?\b|reveal|twist|ölüm|ölüyor|öldü|öldür|son sahne|sonu\b|finali|ifşa|son bölüm/i.test(
    name,
  );

export interface SceneVideo {
  key: string;
  name: string;
  views: number;
}

/** ISO 8601 süre (PT1M30S) → saniye. */
export function isoSeconds(d: string): number {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

export async function searchScenes(
  titles: string[],
  opts: { lang: "tr" | "en"; region: string },
): Promise<SceneVideo[]> {
  const main = titles[0];
  const q = opts.lang === "tr" ? `${main} sahne` : `${titles[titles.length - 1]} scene`;
  const s = await yt<{ items?: { id: { videoId?: string }; snippet?: { title?: string } }[] }>("search", {
    part: "snippet",
    type: "video",
    q,
    maxResults: "15",
    videoEmbeddable: "true",
    safeSearch: "moderate",
    regionCode: opts.region,
    relevanceLanguage: opts.lang,
  });
  const names = titles.map((t) => normalize(t)).filter((t) => t.length >= 2);
  const cand = (s.items ?? [])
    .map((i) => ({ key: i.id.videoId ?? "", name: i.snippet?.title ?? "" }))
    .filter((c) => c.key && names.some((n) => normalize(c.name).includes(n)) && !isTrailerTitle(c.name));
  if (!cand.length) return [];
  const v = await yt<{
    items?: { id: string; contentDetails?: { duration?: string }; statistics?: { viewCount?: string } }[];
  }>("videos", { part: "contentDetails,statistics", id: cand.map((c) => c.key).join(",") });
  const info = new Map((v.items ?? []).map((i) => [i.id, i]));
  return cand
    .map((c) => {
      const i = info.get(c.key);
      const sec = isoSeconds(i?.contentDetails?.duration ?? "");
      return { ...c, sec, views: Number(i?.statistics?.viewCount ?? 0) };
    })
    .filter((c) => c.sec >= 20 && c.sec <= 360)
    .sort((a, b) => b.views - a.views)
    .slice(0, 4)
    .map(({ key, name, views }) => ({ key, name: decodeEntities(name), views }));
}

/** YouTube başlıklarındaki HTML varlıkları (&#39; &amp; …). */
function decodeEntities(s: string): string {
  return s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
