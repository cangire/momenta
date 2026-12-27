// Dış kaynaklardan ayrıntı: içeriğin türüne göre hangisi biliniyorsa o sorulur. Bir kaynağın düşmesi (TMDB dışında)
// diğerlerini durdurmaz.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { findAnilistMatch, getAnilistDetail, type AnilistDetail } from "../_shared/anilist.ts";
import { getMusicDetail, type MusicDetail } from "../_shared/applemusic.ts";
import {
  comicItem,
  findAppleSeries,
  findGcdSeries,
  getGcdDetail,
  getGcdSeries,
  type ComicDetail,
} from "../_shared/comics.ts";
import { getIgdbDetail, type IgdbDetail } from "../_shared/igdb.ts";
import { getAudiobookDetail, getPodcastDetail, type AudiobookDetail, type PodcastDetail } from "../_shared/itunes.ts";
import { getOpenAlexWork, type ArticleDetail } from "../_shared/openalex.ts";
import { getOpenLibraryDetail, type BookDetail } from "../_shared/openlibrary.ts";
import { getSteamReviews, getSteamStoreDetail, type SteamReviews, type SteamStoreDetail } from "../_shared/steam.ts";
import { getTmdbDetail, type CatalogItem, type TmdbDetailResult } from "../_shared/tmdb.ts";
import { channelItem, getChannelDetail, getPlaylistDetail, playlistItem } from "../_shared/youtube.ts";
import { COUNTRY, num0, str0, type Media, type Meta, type MetaStore } from "./common.ts";

export interface Sources {
  tmdb: TmdbDetailResult | null;
  anilist: AnilistDetail | null;
  anilistId: number | null;
  steam: SteamStoreDetail | null;
  steamReviews: SteamReviews | null;
  igdbDetail: IgdbDetail | null;
  book: BookDetail | null;
  article: ArticleDetail | null;
  music: MusicDetail | null;
  podcast: PodcastDetail | null;
  audiobook: AudiobookDetail | null;
  comic: ComicDetail | null;
  /** Bu istekte Apple Books'ta bulunan seri (kapağı ve kimlikleri kaydedilir). */
  comicApple: CatalogItem | null;
  ytDetail: Meta | null;
  ytFresh: CatalogItem | null;
  /** Oynatma listesinin kendi konusu yok: kanalın türleri kullanılır. */
  ytChannelGenres: string[];
}

export const isReadSeries = (type: string) => type === "manga" || type === "novel";
/** Bu türlerin temel bilgisi aramada kataloğa yazılır: detay kaynağı düşse de sayfa açılır. */
export const isSearchFilled = (type: string, meta: Meta) =>
  meta.isbndb_only === true || type === "audiobook" || type === "comic" || type === "youtube";

/** Kataloğa yazar, dış kimlik → içerik kimliği. */
async function upsertBatch(db: SupabaseClient, source: string, items: CatalogItem[]): Promise<Map<string, string>> {
  if (!items.length) return new Map();
  const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: items });
  if (error) throw error;
  return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
}

/** Bu kayda bağlı AniList kimliği; yoksa TMDB başlıklarıyla bulup bağlar. */
async function resolveAnilistId(
  db: SupabaseClient,
  mediaId: string,
  meta: Record<string, unknown>,
  titles: string[],
  year: number | null,
): Promise<number | null> {
  if (typeof meta.anilist_id === "number") return meta.anilist_id;
  const { data } = await db
    .from("external_ids")
    .select("external_id")
    .eq("media_id", mediaId)
    .eq("source", "anilist")
    .maybeSingle();
  if (data) return Number(String(data.external_id).split(":")[1]);

  const found = await findAnilistMatch(titles, year);
  if (found) {
    await db
      .from("external_ids")
      .upsert(
        { media_id: mediaId, source: "anilist", external_id: `anime:${found}` },
        { onConflict: "source,external_id", ignoreDuplicates: true },
      );
  }
  return found;
}

async function fetchAnilist(
  db: SupabaseClient,
  media: Media,
  meta: Meta,
): Promise<Pick<Sources, "anilist" | "anilistId">> {
  let anilist: AnilistDetail | null = null;
  let anilistId: number | null = null;
  if (isReadSeries(media.type) && typeof meta.anilist_id === "number") {
    anilistId = meta.anilist_id;
    anilist = await getAnilistDetail(anilistId, "read").catch((e) => {
      console.warn("AniList manga / novel detayı alınamadı:", e);
      return null;
    });
  } else if (media.type === "anime") {
    try {
      const titles = [media.title, media.original_title].filter((t): t is string => !!t);
      anilistId = await resolveAnilistId(db, media.id, meta, titles, media.year);
      if (anilistId) anilist = await getAnilistDetail(anilistId);
    } catch (e) {
      // AniList düşerse TMDB verisiyle devam et.
      console.warn("AniList detayı alınamadı:", e);
    }
  }

  return { anilist, anilistId };
}

// Çizgi roman: kapak / özet / bağlantı Apple Books'tan (aramada yazılır; eski Comic Vine kayıtlarında burada
// bulunur), künye GCD'den (seri adı + başlangıç yılıyla eşleşir).
// Bulunan Apple kimlikleri `store.meta`ya eklenir.
async function fetchComic(
  db: SupabaseClient,
  media: Media,
  store: MetaStore,
): Promise<Pick<Sources, "comic" | "comicApple">> {
  let comic: ComicDetail | null = null;
  let comicApple: CatalogItem | null = null;
  if (media.type === "comic") {
    try {
      if (typeof store.meta.apple_book_id !== "number") {
        const s = await findAppleSeries(media.title, media.year);
        if (s) {
          comicApple = comicItem(s);
          store.meta = { ...store.meta, ...comicApple.metadata };
          // Aramada aynı seri yeni kayıt açmasın: Apple kimliğini bu kayda bağla.
          await db.from("external_ids").upsert(
            { media_id: media.id, source: "applebooks", external_id: comicApple.external_id },
            {
              onConflict: "source,external_id",
              ignoreDuplicates: true,
            },
          );
        }
        for (const k of ["comicvine_id", "deck", "site_url", "vote_count"]) delete store.meta[k];
      }
      // Eşleşme bir kez yapılır; sonra kimlikle (tek istek; GCD istek sınırı düşük).
      const known = num0(store.meta.gcd_id);
      const series = known
        ? await getGcdSeries(known)
        : await findGcdSeries(media.title, [
            num0(store.meta.series_year),
            typeof store.meta.gcd_year === "number" ? store.meta.gcd_year : null,
            media.year,
          ]);
      if (series) comic = await getGcdDetail(series);
    } catch (e) {
      console.warn("Çizgi roman detayı alınamadı:", e);
    }
  }
  return { comic, comicApple };
}

// YouTube: kanal (bilgiler, seriler, RSS'ten son videolar) ya da seri (sıralı videolar, kanal).
async function fetchYoutube(
  db: SupabaseClient,
  media: Media,
  meta: Meta,
): Promise<Pick<Sources, "ytDetail" | "ytFresh" | "ytChannelGenres">> {
  let ytDetail: Record<string, unknown> | null = null;
  let ytFresh: CatalogItem | null = null;
  // Oynatma listesinin kendi konusu yok: kanalın türleri kullanılır.
  let ytChannelGenres: string[] = [];
  if (media.type === "youtube") {
    try {
      if (meta.yt_kind === "channel" && typeof meta.yt_channel_id === "string") {
        const d = await getChannelDetail(meta.yt_channel_id);
        // Kanalın serileri de kataloğa: sayfalarına bağlanır.
        const lists = d.playlists.map(playlistItem);
        const ids = await upsertBatch(db, "youtube", lists);
        ytFresh = d.channel ? channelItem(d.channel) : null;
        ytDetail = {
          ...(ytFresh?.metadata ?? {}),
          yt_videos: d.videos,
          yt_playlists: lists
            .filter((p) => ids.has(p.external_id))
            .map((p) => ({
              id: ids.get(p.external_id),
              title: p.title,
              thumbUrl: p.poster_url,
              count: p.metadata.item_count ?? null,
            })),
        };
      } else if (meta.yt_kind === "playlist" && typeof meta.yt_playlist_id === "string") {
        const d = await getPlaylistDetail(meta.yt_playlist_id, str0(meta.yt_channel_id));
        const ch = d.channel ? channelItem(d.channel) : null;
        ytChannelGenres = ch?.genres ?? [];
        const chIds = ch ? await upsertBatch(db, "youtube", [ch]) : new Map<string, string>();
        ytFresh = d.playlist ? playlistItem(d.playlist) : null;
        ytDetail = {
          ...(ytFresh?.metadata ?? {}),
          ...(d.videos.length ? { yt_videos: d.videos } : {}),
          yt_channel_media_id: ch ? (chIds.get(ch.external_id) ?? null) : (meta.yt_channel_media_id ?? null),
        };
      }
    } catch (e) {
      console.warn("YouTube detayı alınamadı:", e);
    }
  }

  return { ytDetail, ytFresh, ytChannelGenres };
}

/** Bütün kaynakları sorar; hiçbirinden bilgi gelmezse hata fırlatır. */
export async function fetchSources(db: SupabaseClient, media: Media, store: MetaStore): Promise<Sources> {
  const { meta } = store;
  const hasTmdb = typeof meta.tmdb_id === "number";
  const tmdb: TmdbDetailResult | null = hasTmdb
    ? await getTmdbDetail(meta.tmdb_type as "movie" | "tv", Number(meta.tmdb_id), COUNTRY)
    : null;

  const { anilist, anilistId } = await fetchAnilist(db, media, meta);
  const [steam, steamReviews]: [SteamStoreDetail | null, SteamReviews | null] =
    typeof meta.steam_appid === "number"
      ? await Promise.all([
          getSteamStoreDetail(meta.steam_appid).catch(() => null),
          getSteamReviews(meta.steam_appid).catch(() => null),
        ])
      : [null, null];

  const igdbDetail: IgdbDetail | null =
    typeof meta.igdb_id === "number" ? await getIgdbDetail(meta.igdb_id).catch(() => null) : null;

  const book: BookDetail | null =
    typeof meta.ol_work_id === "string" ? await getOpenLibraryDetail(meta.ol_work_id).catch(() => null) : null;

  const article: ArticleDetail | null =
    typeof meta.openalex_id === "string" ? await getOpenAlexWork(meta.openalex_id).catch(() => null) : null;

  const music: MusicDetail | null =
    typeof meta.apple_music_id === "number" && (meta.music_kind === "album" || meta.music_kind === "track")
      ? await getMusicDetail(meta.music_kind, meta.apple_music_id).catch((e) => {
          console.warn("Apple Music detayı alınamadı:", e);
          return null;
        })
      : null;

  const podcast: PodcastDetail | null =
    media.type === "podcast" && typeof meta.itunes_id === "number"
      ? await getPodcastDetail(meta.itunes_id).catch((e) => {
          console.warn("Podcast detayı alınamadı:", e);
          return null;
        })
      : null;

  // Sesli kitap: okuyan, süre, yayıncı Apple Books sayfasından (yoksa aramadaki bilgilerle devam).
  const audiobook: AudiobookDetail | null =
    media.type === "audiobook" && typeof meta.apple_url === "string"
      ? await getAudiobookDetail(meta.apple_url).catch((e) => {
          console.warn("Sesli kitap detayı alınamadı:", e);
          return null;
        })
      : null;
  const { comic, comicApple } = await fetchComic(db, media, store);
  const { ytDetail, ytFresh, ytChannelGenres } = await fetchYoutube(db, media, store.meta);

  if (
    !tmdb &&
    !anilist &&
    !steam &&
    !igdbDetail &&
    !book &&
    !article &&
    !music &&
    !podcast &&
    !isSearchFilled(media.type, store.meta)
  ) {
    throw new Error("Hiçbir kaynaktan detay alınamadı");
  }
  return {
    tmdb,
    anilist,
    anilistId,
    steam,
    steamReviews,
    igdbDetail,
    book,
    article,
    music,
    podcast,
    audiobook,
    comic,
    comicApple,
    ytDetail,
    ytFresh,
    ytChannelGenres,
  };
}
