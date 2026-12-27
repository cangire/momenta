// İçerik detayı + "nerede izlenir".
// Kaynaklar: TMDB (film/dizi/anime, TR platformları) ve AniList (anime: açıklama, karakterler,
// uluslararası yayın linkleri; manga / novel: özet, yazar / çizer, bölüm / cilt, yayın durumu, okuma linkleri). Veri 24 saat önbellekte tutulur.

import { canServeOld, mergeMetadata, metadataDiff } from "../_shared/metadata.ts";
import { itadEnabled, itadLookup, itadPricesForPage, type GamePrices } from "../_shared/itad.ts";
import { adminClient, cors, getUserId, internalOnly, rateLimited } from "../_shared/http.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  audiobookLinks,
  getAudiobookDetail,
  getPodcastDetail,
  podcastLinks,
  type AudiobookDetail,
  type PodcastDetail,
} from "../_shared/itunes.ts";
import { comicItem, comicLinks, findAppleSeries, findGcdSeries, getGcdDetail, getGcdSeries, type ComicDetail } from "../_shared/comics.ts";
import { channelItem, getChannelDetail, getPlaylistDetail, playlistItem } from "../_shared/youtube.ts";
import type { CatalogItem } from "../_shared/tmdb.ts";
import { getMusicDetail, type MusicDetail } from "../_shared/applemusic.ts";
import { lastAired, nextAiring } from "../_shared/episodes.ts";
import { findAnilistMatch, getAnilistDetail, type AnilistDetail } from "../_shared/anilist.ts";
import { getIgdbDetail, type IgdbDetail } from "../_shared/igdb.ts";
import { getOpenAlexWork, YOK_TEZ_URL, type ArticleDetail } from "../_shared/openalex.ts";
import { bookStoreLinks, getOpenLibraryDetail, type BookDetail } from "../_shared/openlibrary.ts";
import { getSteamStoreDetail, type SteamStoreDetail, getSteamReviews, type SteamReviews } from "../_shared/steam.ts";
import { getTmdbDetail, tmdbLocalized, tmdbProviders, type TmdbDetailResult } from "../_shared/tmdb.ts";
import { lang, region, withLang, L, displayTitles } from "../_shared/i18n.ts";
import { momentaRatings } from "../_shared/momenta-rating.ts";

const COUNTRY = "TR";
/** Bölgeye bağlı olmayan linkler (AniList) bu "ülke" koduyla saklanır. */
const GLOBAL = "GLOBAL";
const str0 = (v: unknown) => (typeof v === "string" && v ? v : null);
const num0 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const PRICE_CACHE_MS = 6 * 60 * 60 * 1000;
const CACHE_MS = 24 * 60 * 60 * 1000;
/** Detay biçimi değişince artır — eski önbellek beklemeden tazelenir. */
const DETAIL_VERSION = 16;
/** Türkiye'ye göre bugün (YYYY-MM-DD). */
const todayTr = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

interface AvailabilityRow {
  media_id: string;
  country: string;
  provider: string;
  kind: string;
  provider_logo_url: string | null;
  display_priority: number;
  url: string | null;
}

/** Bir ülkenin listesini baştan yazar. */
async function replaceAvailability(db: SupabaseClient, mediaId: string, country: string, rows: AvailabilityRow[]) {
  const { error: delErr } = await db.from("availability").delete().eq("media_id", mediaId).eq("country", country);
  if (delErr) throw delErr;
  if (rows.length) {
    const { error } = await db.from("availability").insert(rows);
    if (error) throw error;
  }
}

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

const ROLE_EN: Record<string, string> = {
  Sanatçı: "Artist",
  Yaratıcı: "Creator",
  Yönetmen: "Director",
  Yazar: "Author",
  "Yazar ve çizer": "Story & art",
  Çizer: "Art",
  "Orijinal eser": "Original creator",
  İllüstratör: "Illustration",
  Okuyan: "Narrator",
  Mürekkep: "Inks",
  Renklendirme: "Colors",
  Kapak: "Cover",
};
/** Karakter satırları önbelleğe Türkçe yazılır (AniList); yanıtta istek diline çevrilir. */
function characterLine(c: string | null): string | null {
  if (!c) return c;
  if (c === "Ana karakter") return L(c, "Main character");
  if (c === "Yan karakter") return L(c, "Supporting character");
  return c.startsWith("Seslendiren: ") ? L(c, `Voiced by ${c.slice("Seslendiren: ".length)}`) : c;
}
const PROVIDER_EN: Record<string, string> = {
  "Açık erişim": "Open access",
  "Yayıncı sayfası": "Publisher page",
  Yayın: "Broadcast",
};

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Dış API kotalarını korumak için yalnızca oturum açmış kullanıcılar (uygulama her zaman oturumla çağırır).
  const limitDb = adminClient();
  const limitUser = await getUserId(req, limitDb);
  // Sunucu işleri (tmdb-refresh, toplu tazeleme) gizli başlıkla çağırır: oturum ve istek sınırı yok.
  const internal = !limitUser && req.headers.has("x-internal-secret") && !(await internalOnly(req, limitDb));
  if (!limitUser && !internal) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = internal ? null : await rateLimited(limitDb, limitUser!, "detail", 120, 60);
  if (limited) return limited;

  let id = "";
  // Uygulama eski bilgiyi gösterdikten sonra yenisini `fresh` ile ister.
  let fresh = false;
  try {
    ({ id = "", fresh = false } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  if (!UUID_RE.test(id)) return json({ error: L("Geçersiz içerik kimliği", "Invalid content ID") }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  return detail(db, id, internal || fresh === true);
}));

/** İçerik ayrıntısı. `wait`: süresi geçmiş bilgi dış kaynaklardan tazelenmeden yanıt verilmez. Hata fırlatmaz. */
async function detail(db: SupabaseClient, id: string, wait: boolean): Promise<Response> {
  try {
    const { data: media, error } = await db
      .from("media_items")
      .select("id, type, title, original_title, year, poster_url, genres, metadata")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!media) return json({ error: L("İçerik bulunamadı", "Content not found") }, 404);

    let meta = (media.metadata ?? {}) as Record<string, unknown>;
    // Kayıtlı hâl: yalnızca buna göre değişen alanlar yazılır.
    let saved = { ...meta };
    const saveMeta = async () => {
      const { patch, remove } = metadataDiff(saved, meta);
      await mergeMetadata(db, id, patch, remove);
      saved = { ...meta };
    };
    let genres = media.genres as string[];
    const fetchedAt = typeof meta.detail_fetched_at === "string" ? Date.parse(meta.detail_fetched_at) : 0;

    // Önbellek eskiyse kaynaklardan tazele.
    // Makale köşesindeki (RSS) yazılar dış kaynaktan tazelenmez: bilgileri akıştan gelir; "Oku" yayının sayfasına.
    const feedArticle = typeof meta.feed_source === "string" && typeof meta.article_url === "string";
    if (feedArticle) {
      await replaceAvailability(db, id, COUNTRY, [
        {
          media_id: id,
          country: COUNTRY,
          provider: str0(meta.venue) ?? "Yayın",
          kind: "free",
          provider_logo_url: null,
          display_priority: 0,
          url: meta.article_url as string,
        },
      ]);
    }
    const stale = !feedArticle && (Date.now() - fetchedAt > CACHE_MS || meta.detail_version !== DETAIL_VERSION);
    // Elde yakın tarihli bilgi varsa sayfa dış kaynakları beklemez: o gösterilir, arkada tazelenir; uygulama birkaç
    // saniye sonra yenisini ister (`refreshing`).
    const refreshing = stale && !wait && canServeOld(fetchedAt);
    if (refreshing) EdgeRuntime.waitUntil(detail(db, id, true));
    if (stale && !refreshing) {
      const hasTmdb = typeof meta.tmdb_id === "number";
      const tmdb: TmdbDetailResult | null = hasTmdb
        ? await getTmdbDetail(meta.tmdb_type as "movie" | "tv", Number(meta.tmdb_id), COUNTRY)
        : null;

      let anilist: AnilistDetail | null = null;
      let anilistId: number | null = null;
      const readSeries = media.type === "manga" || media.type === "novel";
      if (readSeries && typeof meta.anilist_id === "number") {
        anilistId = meta.anilist_id;
        anilist = await getAnilistDetail(anilistId, "read").catch((e) => {
          console.warn("AniList manga / novel detayı alınamadı:", e);
          return null;
        });
      } else if (media.type === "anime") {
        try {
          const titles = [media.title, media.original_title].filter((t): t is string => !!t);
          anilistId = await resolveAnilistId(db, id, meta, titles, media.year);
          if (anilistId) anilist = await getAnilistDetail(anilistId);
        } catch (e) {
          // AniList düşerse TMDB verisiyle devam et.
          console.warn("AniList detayı alınamadı:", e);
        }
      }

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
      // Çizgi roman: kapak / özet / bağlantı Apple Books'tan (aramada yazılır; eski Comic Vine kayıtlarında burada
      // bulunur), künye GCD'den (seri adı + başlangıç yılıyla eşleşir).
      let comic: ComicDetail | null = null;
      let comicApple: CatalogItem | null = null;
      if (media.type === "comic") {
        try {
          if (typeof meta.apple_book_id !== "number") {
            const s = await findAppleSeries(media.title, media.year);
            if (s) {
              comicApple = comicItem(s);
              meta = { ...meta, ...comicApple.metadata };
              // Aramada aynı seri yeni kayıt açmasın: Apple kimliğini bu kayda bağla.
              await db
                .from("external_ids")
                .upsert({ media_id: id, source: "applebooks", external_id: comicApple.external_id }, {
                  onConflict: "source,external_id",
                  ignoreDuplicates: true,
                });
            }
            for (const k of ["comicvine_id", "deck", "site_url", "vote_count"]) delete meta[k];
          }
          // Eşleşme bir kez yapılır; sonra kimlikle (tek istek; GCD istek sınırı düşük).
          const known = num0(meta.gcd_id);
          const series = known ? await getGcdSeries(known) : await findGcdSeries(media.title, [
            num0(meta.series_year),
            typeof meta.gcd_year === "number" ? meta.gcd_year : null,
            media.year,
          ]);
          if (series) comic = await getGcdDetail(series);
        } catch (e) {
          console.warn("Çizgi roman detayı alınamadı:", e);
        }
      }
      // YouTube: kanal (bilgiler, seriler, RSS'ten son videolar) ya da seri (sıralı videolar, kanal).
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

      // Bu türlerin temel bilgisi aramada kataloğa yazılır: detay kaynağı düşse de sayfa açılır.
      const searchFilled = media.type === "audiobook" || media.type === "comic" || media.type === "youtube";

      if (!tmdb && !anilist && !steam && !igdbDetail && !book && !article && !music && !podcast && !searchFilled) {
        throw new Error("Hiçbir kaynaktan detay alınamadı");
      }

      meta = {
        ...meta,
        // Oyunlarda Steam'in Türkçe açıklaması IGDB'nin İngilizce özetinden önce gelir.
        overview:
          tmdb?.overview ??
          anilist?.overview ??
          steam?.overview ??
          igdbDetail?.overview ??
          book?.overview ??
          article?.overview ??
          music?.overview ??
          podcast?.overview ??
          audiobook?.overview ??
          (typeof meta.overview === "string" ? meta.overview : null) ??
          null,
        tagline: tmdb?.tagline ?? null,
        backdrop_url: tmdb?.backdrop_url ?? anilist?.bannerUrl ?? igdbDetail?.backdropUrl ?? steam?.backdropUrl ?? null,
        runtime_minutes:
          tmdb?.runtime_minutes ??
          anilist?.durationMinutes ??
          (music?.durationSec ? Math.round(music.durationSec / 60) : null) ??
          audiobook?.durationMinutes ??
          null,
        duration_sec: music?.durationSec ?? null,
        tracks: music?.tracks ?? null,
        podcast_episodes: podcast?.episodes ?? null,
        episode_count: podcast?.episodeCount ?? meta.episode_count ?? null,
        preview_url: music?.previewUrl ?? meta.preview_url ?? null,
        seasons: tmdb?.seasons ?? null,
        // Bölüm takibi: sezon başına bölüm sayısı (animede AniList'in toplam bölümü tek sezon sayılır).
        season_episodes: tmdb?.season_episodes ?? (anilist?.episodes ? [anilist.episodes] : null),
        // Yayınlanan son bölüm ("Güncele gel"); sezon sayılarıyla aynı kaynaktan.
        aired: tmdb?.season_episodes ? tmdb.aired : (anilist?.aired ?? null),
        episodes: tmdb?.episodes ?? anilist?.episodes ?? null,
        // Manga / novel: AniList'in en güncel bölüm, cilt ve yayın durumu bilgisi (devam eden serilerde sayı boş).
        ...(readSeries && anilist
          ? {
              read_format: anilist.readFormat,
              publish_status: anilist.publishStatus,
              chapters: anilist.chapters,
              volumes: anilist.volumes,
              staff: anilist.staff,
              authors: anilist.staff.map((s) => s.name),
            }
          : {}),
        vote_average:
          tmdb?.vote_average ??
          anilist?.voteAverage ??
          igdbDetail?.voteAverage ??
          steam?.score ??
          book?.voteAverage ??
          (typeof meta.vote_average === "number" ? meta.vote_average : null),
        platforms: igdbDetail?.platforms ?? (steam ? ["PC"] : []),
        developer: igdbDetail?.developer ?? null,
        // Animede karakterler + seslendirenler oyuncu listesinden daha anlamlı.
        cast: anilist?.characters.length
          ? anilist.characters
          : comic?.characters.length
            ? comic.characters
            : (tmdb?.cast ?? []),
        cast_kind: anilist?.characters.length || comic?.characters.length ? "characters" : "actors",
        // Yönetmen / yaratıcı (film, dizi) — kişi sayfasına bağlanır.
        people: music?.artist
          ? [{ personId: `am:${music.artist.id}`, name: music.artist.name, role: "Sanatçı" }]
          : (tmdb?.directors ?? []).map((d) => ({
              ...d,
              role: meta.tmdb_type === "tv" ? "Yaratıcı" : "Yönetmen",
            })),
        // Sesli kitap: yazar ve okuyan(lar), yayıncı.
        ...(media.type === "audiobook"
          ? {
              staff: [
                ...((meta.authors ?? []) as string[]).map((n) => ({ name: n, role: "Yazar" })),
                ...(audiobook?.narrators ?? []).map((n) => ({ name: n, role: "Okuyan" })),
              ],
              publisher: audiobook?.publisher ?? meta.publisher ?? null,
            }
          : {}),
        // YouTube: istatistikler, videolar, seriler (anahtar yoksa kanalın RSS videoları yine gelir).
        ...(ytDetail ?? {}),
        // Çizgi roman: yayıncı, sayı sayısı, yazar / çizer, yayın durumu.
        ...(comic
          ? {
              gcd_id: comic.gcdId,
              gcd_year: comic.yearBegan,
              publisher: comic.publisher,
              issues: comic.issues,
              staff: comic.staff,
              authors: comic.staff.some((s) => s.role === "Yazar")
                ? comic.staff.filter((s) => s.role === "Yazar").map((s) => s.name)
                : meta.authors ?? [],
              publish_status: comic.publishStatus,
            }
          : {}),
        anilist_id: anilistId ?? meta.anilist_id ?? null,
        // Steam inceleme özeti: yanıt yoksa eskisi kalır (gece işi steam-reviews de tazeler).
        ...(steamReviews ? { steam_reviews: steamReviews, steam_reviews_checked_at: new Date().toISOString() } : {}),
        detail_fetched_at: new Date().toISOString(),
        detail_version: DETAIL_VERSION,
      };
      if (tmdb?.genres.length) genres = tmdb.genres;
      else if (anilist?.genres.length) genres = anilist.genres;
      else if (igdbDetail?.genres.length) genres = igdbDetail.genres;
      else if (steam?.genres.length) genres = steam.genres;
      else if (book?.subjects.length) genres = book.subjects;
      else if (article?.topics.length) genres = article.topics;
      else if (music?.genres.length) genres = music.genres;
      else if (podcast?.genres.length) genres = podcast.genres;
      else if (comic?.genres.length) genres = comic.genres;
      else if (ytFresh?.genres.length) genres = ytFresh.genres;
      else if (ytChannelGenres.length) genres = ytChannelGenres;

      await saveMeta();
      const { error: upErr } = await db
        .from("media_items")
        .update({
          genres,
          // Animede başlık AniList'ten (İngilizce/romaji + Japonca).
          ...(anilist ? { title: anilist.title, original_title: anilist.originalTitle } : {}),
          // Yalnızca AniList'te olan kayıtlarda poster/yıl da oradan gelir.
          ...(tmdb
            ? {}
            : {
                poster_url: anilist?.posterUrl ?? media.poster_url,
                year:
                  anilist?.year ?? steam?.year ?? music?.year ?? comic?.yearBegan ?? podcast?.startYear ?? media.year,
                ...(comicApple ? { poster_url: comicApple.poster_url ?? media.poster_url } : {}),
                ...(ytFresh
                  ? { title: ytFresh.title, original_title: ytFresh.original_title, poster_url: ytFresh.poster_url ?? media.poster_url }
                  : {}),
              }),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (upErr) throw upErr;

      if (article) {
        const links = [
          ...(article.oaUrl ? [{ provider: "Açık erişim", kind: "free", url: article.oaUrl }] : []),
          ...(article.landingUrl && article.landingUrl !== article.oaUrl
            ? [{ provider: "Yayıncı sayfası", kind: "store", url: article.landingUrl }]
            : []),
          ...(article.isThesis ? [{ provider: "YÖK Tez Merkezi", kind: "store", url: YOK_TEZ_URL }] : []),
        ];
        await replaceAvailability(
          db,
          id,
          COUNTRY,
          links.map((l, i) => ({
            media_id: id,
            country: COUNTRY,
            provider: l.provider,
            kind: l.kind,
            provider_logo_url: null,
            display_priority: i,
            url: l.url,
          })),
        );
      }
      if (podcast) {
        await replaceAvailability(
          db,
          id,
          GLOBAL,
          podcastLinks(podcast.title, podcast.appleUrl).map((l, i) => ({
            media_id: id,
            country: GLOBAL,
            provider: l.provider,
            kind: "stream",
            provider_logo_url: null,
            display_priority: i,
            url: l.url,
          })),
        );
      }
      if (media.type === "audiobook") {
        const author = Array.isArray(meta.authors) ? (meta.authors[0] as string) : null;
        await replaceAvailability(
          db,
          id,
          GLOBAL,
          audiobookLinks(media.title, author, str0(meta.apple_url)).map((l, i) => ({
            media_id: id,
            country: GLOBAL,
            provider: l.provider,
            kind: "stream",
            provider_logo_url: null,
            display_priority: i,
            url: l.url,
          })),
        );
      }
      if (media.type === "youtube" && typeof meta.url === "string") {
        await replaceAvailability(db, id, GLOBAL, [
          {
            media_id: id,
            country: GLOBAL,
            provider: "YouTube",
            kind: "free",
            provider_logo_url: null,
            display_priority: 0,
            url: meta.url,
          },
        ]);
      }
      if (media.type === "comic") {
        await replaceAvailability(
          db,
          id,
          GLOBAL,
          comicLinks(media.title, str0(meta.apple_url), comic?.gcdId ?? num0(meta.gcd_id)).map((l, i) => ({
            media_id: id,
            country: GLOBAL,
            provider: l.provider,
            kind: "store",
            provider_logo_url: null,
            display_priority: i,
            url: l.url,
          })),
        );
      }
      if (music) {
        // Dinleme linkleri bölgeye bağlı değil.
        await replaceAvailability(
          db,
          id,
          GLOBAL,
          music.links.map((l, i) => ({
            media_id: id,
            country: GLOBAL,
            provider: l.provider,
            kind: "stream",
            provider_logo_url: null,
            display_priority: i,
            url: l.url,
          })),
        );
      }
      if (book) {
        const author = Array.isArray(meta.authors) ? (meta.authors[0] as string) : null;
        await replaceAvailability(
          db,
          id,
          COUNTRY,
          bookStoreLinks(media.title, author).map((l, i) => ({
            media_id: id,
            country: COUNTRY,
            provider: l.provider,
            kind: "store",
            provider_logo_url: null,
            display_priority: i,
            url: l.url,
          })),
        );
      }
      if (tmdb || steam) {
        const rows: (AvailabilityRow & { price?: number | null; currency?: string | null })[] = [
          ...(tmdb?.providers ?? []).map((p) => ({
            media_id: id,
            country: COUNTRY,
            provider: p.provider,
            kind: p.kind,
            provider_logo_url: p.logo_url,
            display_priority: p.display_priority,
            url: tmdb!.watch_link,
          })),
          ...(steam
            ? [
                {
                  media_id: id,
                  country: COUNTRY,
                  provider: "Steam",
                  kind: steam.isFree ? "free" : "store",
                  provider_logo_url: null,
                  display_priority: 0,
                  url: steam.storeUrl,
                  price: steam.isFree ? 0 : (steam.price?.amount ?? null),
                  currency: steam.price?.currency ?? null,
                },
              ]
            : []),
        ];
        await replaceAvailability(db, id, COUNTRY, rows);
      }
      if (!music && !podcast && !searchFilled)
        await replaceAvailability(
          db,
          id,
          GLOBAL,
          (anilist?.streaming ?? []).map((s, i) => ({
            media_id: id,
            country: GLOBAL,
            provider: s.site,
            kind: "stream",
            provider_logo_url: s.iconUrl,
            display_priority: i,
            url: s.url,
          })),
        );
    }

    // Türkiye dışındaki kullanıcı: film / dizi platformları kendi bölgesinden (TMDB / JustWatch, 24 saat önbellek;
    // ülke başına ayrı satırlar, Türkiye önbelleği değişmez).
    const userRegion = region();
    const regional =
      userRegion !== COUNTRY && typeof meta.tmdb_id === "number" && (meta.tmdb_type === "movie" || meta.tmdb_type === "tv");
    if (regional) {
      const at = (meta.region_at ?? {}) as Record<string, string>;
      if (!at[userRegion] || Date.now() - Date.parse(at[userRegion]) > CACHE_MS) {
        try {
          const { providers, link } = await tmdbProviders(meta.tmdb_type as "movie" | "tv", Number(meta.tmdb_id), userRegion);
          await replaceAvailability(
            db,
            id,
            userRegion,
            providers.map((p) => ({
              media_id: id,
              country: userRegion,
              provider: p.provider,
              kind: p.kind,
              provider_logo_url: p.logo_url,
              display_priority: p.display_priority,
              url: link,
            })),
          );
          meta = { ...meta, region_at: { ...at, [userRegion]: new Date().toISOString() } };
          await saveMeta();
        } catch (e) {
          console.warn("Bölge platformları alınamadı", userRegion, e);
        }
      }
    }

    // Oyun: mağazalar arası fiyatlar (IsThereAnyDeal, 6 saat önbellek). ITAD kimliği Steam appid'den ya da addan.
    // Türkiye dışındaki kullanıcıya kendi bölgesinin fiyatları (metadata.itad_regional[ülke]).
    let storePrices: GamePrices | null = null;
    if (media.type === "game" && itadEnabled() && userRegion !== COUNTRY) {
      const all = (meta.itad_regional ?? {}) as Record<string, { at: string; prices: GamePrices | null }>;
      const cur = all[userRegion];
      if (cur && (refreshing || Date.now() - Date.parse(cur.at) < PRICE_CACHE_MS)) storePrices = cur.prices;
      else {
        try {
          let itadId = typeof meta.itad_id === "string" && meta.itad_id ? meta.itad_id : null;
          if (!itadId)
            itadId = await itadLookup({
              appid: typeof meta.steam_appid === "number" ? meta.steam_appid : null,
              title: media.title,
            });
          if (itadId) storePrices = await itadPricesForPage(itadId, userRegion);
          meta = {
            ...meta,
            itad_id: itadId ?? "",
            itad_regional: { ...all, [userRegion]: { at: new Date().toISOString(), prices: storePrices } },
          };
          await saveMeta();
        } catch (e) {
          console.warn("ITAD bölge fiyatları alınamadı", userRegion, e);
        }
      }
    } else if (media.type === "game" && itadEnabled()) {
      const checked = typeof meta.itad_checked_at === "string" ? Date.parse(meta.itad_checked_at) : 0;
      if (refreshing || Date.now() - checked < PRICE_CACHE_MS) storePrices = (meta.itad_prices as GamePrices | null) ?? null;
      else {
        try {
          let itadId = typeof meta.itad_id === "string" && meta.itad_id ? meta.itad_id : null;
          if (!itadId)
            itadId = await itadLookup({
              appid: typeof meta.steam_appid === "number" ? meta.steam_appid : null,
              title: media.title,
            });
          if (itadId) storePrices = await itadPricesForPage(itadId);
          meta = {
            ...meta,
            itad_id: itadId ?? "",
            itad_prices: storePrices,
            itad_checked_at: new Date().toISOString(),
          };
          await saveMeta();
        } catch (e) {
          console.warn("ITAD fiyatları alınamadı", e);
        }
      }
    }

    // Birbirinden bağımsız iki okuma: paralel.
    const [{ data: avail, error: avErr }, { data: fresh }] = await Promise.all([
      db
        .from("availability")
        .select("provider, kind, provider_logo_url, url, price, currency, country")
        .eq("media_id", id)
        .in("country", [regional ? userRegion : COUNTRY, GLOBAL])
        .order("display_priority"),
      db.from("media_items").select("title, original_title, poster_url, year").eq("id", id).single(),
    ]);
    if (avErr) throw avErr;

    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const str = (v: unknown) => (typeof v === "string" ? v : null);

    // İngilizce kullanıcı: TMDB içeriklerinde ad, kapak, özet ve slogan İngilizce katmandan (metadata.en; yoksa ya
    // da eskiyse TMDB'den alınıp kaydedilir). Türkçe önbellek değişmez.
    let en: Record<string, unknown> | null = null;
    if (lang() === "en" && typeof meta.tmdb_id === "number") {
      const cur = (meta.en ?? null) as Record<string, unknown> | null;
      const fresh7d = typeof cur?.fetched_at === "string" && Date.now() - Date.parse(cur.fetched_at) < 7 * 86400_000;
      if (cur && fresh7d && "tagline" in cur) en = cur;
      else {
        try {
          const loc = await tmdbLocalized(meta.tmdb_type as "movie" | "tv", Number(meta.tmdb_id));
          en = { ...(cur ?? {}), ...loc, fetched_at: new Date().toISOString() };
          meta = { ...meta, en };
          await saveMeta();
        } catch (e) {
          console.warn("İngilizce katman alınamadı:", e);
          en = cur;
        }
      }
    }

    const sources = [
      ...(meta.tmdb_id ? ["tmdb", "justwatch"] : []),
      ...(meta.anilist_id ? ["anilist"] : []),
      ...(meta.steam_appid ? ["steam"] : []),
      ...(meta.igdb_id ? ["igdb"] : []),
      ...(meta.ol_work_id ? ["openlibrary"] : []),
      ...(meta.openalex_id ? ["openalex"] : []),
      ...(meta.apple_music_id ? ["applemusic"] : []),
      ...(meta.itunes_id ? [media.type === "audiobook" ? "applebooks" : "itunes"] : []),
      ...(meta.apple_book_id ? ["applecomics"] : []),
      ...(meta.gcd_id ? ["gcd"] : []),
      ...(media.type === "youtube" ? ["youtube"] : []),
    ];
    // Kaynağa geri bağlantı (Open Library, AniList, GCD bunu istiyor).
    const sourceLinks: Record<string, string> = {
      ...(typeof meta.ol_work_id === "string" ? { openlibrary: `https://openlibrary.org/works/${meta.ol_work_id}` } : {}),
      ...(typeof meta.anilist_id === "number"
        ? { anilist: `https://anilist.co/${media.type === "anime" ? "anime" : "manga"}/${meta.anilist_id}` }
        : {}),
      ...(typeof meta.gcd_id === "number" ? { gcd: `https://www.comics.org/series/${meta.gcd_id}/` } : {}),
    };

    // Kitaplar: kayıtlı ad Türkçe baskının adı olabilir; İngilizce kullanıcıya İngilizce baskı adı, yoksa eser adı.
    const bookEn =
      lang() === "en" && media.type === "book"
        ? (str((meta.en as Record<string, unknown> | undefined)?.title) ?? str(meta.work_title))
        : null;

    // İçerik adı tercihi (Ayarlar → İçerik adları) en sonda: auto kuralıyla seçilen ad ve ikinci satır üzerine.
    const names = displayTitles({
      type: media.type,
      title: str(en?.title) ?? bookEn ?? fresh?.title ?? media.title,
      // İngilizce katmanın kendi ikinci satırı (aramadaki kural); eski katmanda yoksa kayıtlı ikinci satır.
      // İkinci satır adla aynıysa gösterilmez.
      original_title: (() => {
        const sub =
          en && "original_title" in en
            ? str(en.original_title)
            : (fresh?.original_title ?? media.original_title);
        return en?.title && sub === en.title ? null : sub;
      })(),
      metadata: meta,
    });

    return json({
      ...(refreshing ? { refreshing: true } : {}),
      id: media.id,
      type: media.type,
      title: names.title,
      originalTitle: names.originalTitle,
      year: fresh?.year ?? media.year,
      posterUrl: str(en?.poster_url) ?? fresh?.poster_url ?? media.poster_url,
      genres,
      overview: str(en?.overview) ?? str(meta.overview),
      // Sizden gelenler eseri: uygulamada eser sayfasına bağlantı.
      creationId: str(meta.creation_id),
      tagline: en ? str(en.tagline) : str(meta.tagline),
      backdropUrl: str(meta.backdrop_url),
      runtimeMinutes: num(meta.runtime_minutes),
      seasons: num(meta.seasons),
      episodes: num(meta.episodes),
      voteAverage: num(meta.vote_average),
      // Momenta kullanıcılarının ortalaması (en az 5 oy, gizli hesaplar hariç); kaynağın puanından ayrı gösterilir.
      momentaRating: (await momentaRatings(db, [media.id])).get(media.id) ?? null,
      cast: (Array.isArray(meta.cast) ? (meta.cast as { character: string | null }[]) : []).map((c) => ({
        ...c,
        character: characterLine(c.character),
      })),
      castKind: meta.cast_kind === "characters" ? "characters" : "actors",
      platforms: Array.isArray(meta.platforms) ? meta.platforms : [],
      developer: str(meta.developer),
      authors: Array.isArray(meta.authors) ? meta.authors : [],
      // Roller ve sağlayıcı adları önbelleğe Türkçe yazılır; yanıtta istek diline çevrilir.
      people: [
        ...(Array.isArray(meta.people) ? meta.people : []),
        // Makalelerde yazarlar (OpenAlex).
        ...(Array.isArray(meta.author_ids) && Array.isArray(meta.authors)
          ? (meta.author_ids as string[])
              .slice(0, 5)
              .map((k, i) => ({ personId: `oa:${k}`, name: (meta.authors as string[])[i], role: "Yazar", k }))
              .filter((p) => p.k)
              .map(({ k: _k, ...p }) => p)
          : []),
        // Kitaplarda yazar (Open Library yazar kimliği aramada kaydedilir).
        ...(Array.isArray(meta.author_keys) && Array.isArray(meta.authors)
          ? (meta.author_keys as string[]).map((k, i) => ({
              personId: `ol:${k}`,
              name: (meta.authors as string[])[i] ?? (meta.authors as string[])[0],
              role: "Yazar",
            }))
          : []),
      ].map((p) => ({ ...p, role: L(String(p.role), ROLE_EN[String(p.role)] ?? String(p.role)) })),
      // Manga / novel: yazar, çizer (AniList'te kişi sayfası yok; bağlantısız satır).
      staff: (Array.isArray(meta.staff) ? (meta.staff as { name: string; role: string }[]) : []).map((s) => ({
        name: s.name,
        role: L(s.role, ROLE_EN[s.role] ?? s.role),
      })),
      readFormat: str(meta.read_format),
      publishStatus: str(meta.publish_status),
      chapters: num(meta.chapters),
      issues: num(meta.issues),
      youtube:
        media.type === "youtube"
          ? {
              kind: meta.yt_kind === "playlist" ? "playlist" : "channel",
              url: str(meta.url),
              channelTitle: str(meta.channel_title),
              channelMediaId: str(meta.yt_channel_media_id),
              subscribers: num(meta.subscribers),
              videoCount: num(meta.video_count),
              itemCount: num(meta.item_count),
              videos: Array.isArray(meta.yt_videos) ? meta.yt_videos : [],
              playlists: Array.isArray(meta.yt_playlists) ? meta.yt_playlists : [],
            }
          : null,
      publisher: str(meta.publisher),
      volumes: num(meta.volumes),
      pages: num(meta.pages),
      venue: str(meta.venue),
      citations: num(meta.citations),
      steamReviews:
        meta.steam_reviews && typeof (meta.steam_reviews as SteamReviews).positive_pct === "number"
          ? {
              positivePct: (meta.steam_reviews as SteamReviews).positive_pct,
              total: (meta.steam_reviews as SteamReviews).total,
            }
          : null,
      doi: str(meta.doi),
      musicKind: meta.music_kind === "album" || meta.music_kind === "track" ? meta.music_kind : null,
      tracks: Array.isArray(meta.tracks) ? meta.tracks : [],
      previewUrl: str(meta.preview_url),
      // Eski uygulama sürümleri bununla Deezer'dan önizleme ister: artık gönderilmez (Apple önizlemesi kullanılır).
      deezerId: null,
      appleMusicId: num(meta.apple_music_id),
      podcastEpisodes: Array.isArray(meta.podcast_episodes) ? meta.podcast_episodes : [],
      episodeCount: num(meta.episode_count),
      seasonEpisodes: Array.isArray(meta.season_episodes) ? meta.season_episodes : null,
      lastAired: lastAired(meta.aired, todayTr()),
      nextAiring: nextAiring(meta.aired, todayTr()),
      availability: (avail ?? []).map((a) => ({
        provider: L(a.provider, PROVIDER_EN[a.provider] ?? a.provider),
        kind: a.kind,
        logoUrl: a.provider_logo_url,
        url: a.url,
        price: a.price,
        currency: a.currency,
        global: a.country === GLOBAL,
      })),
      sources,
      sourceLinks,
      storePrices: (storePrices?.deals ?? []).slice(0, 10),
      priceLow:
        storePrices?.lowCents != null ? { cents: storePrices.lowCents, currency: storePrices.lowCurrency } : null,
    });
  } catch (e) {
    console.error(e);
    return json({ error: L("Detay şu an alınamıyor", "Details are unavailable right now") }, 500);
  }
}
