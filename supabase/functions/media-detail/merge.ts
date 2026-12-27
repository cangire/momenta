// Kaynaklardan gelenleri tek kayda birleştirme (ağ ya da veritabanı yok).

import type { Media, Meta } from "./common.ts";
import { DETAIL_VERSION } from "./common.ts";
import { isReadSeries, type Sources } from "./sources.ts";

/** Ek bilgi: bir alan birden çok kaynakta varsa en iyi Türkçe / en güvenilir olan kazanır. */
export function mergeMeta(media: Media, meta: Meta, s: Sources): Meta {
  const {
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
    ytDetail,
  } = s;
  return {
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
    // Uygulama bununla podcastin hâlâ yayında olup olmadığını anlar ("Dinledim" / "Bıraktım").
    last_episode_at: podcast?.lastEpisodeAt ?? meta.last_episode_at ?? null,
    preview_url: music?.previewUrl ?? meta.preview_url ?? null,
    seasons: tmdb?.seasons ?? null,
    // Bölüm takibi: sezon başına bölüm sayısı (animede AniList'in toplam bölümü tek sezon sayılır).
    season_episodes: tmdb?.season_episodes ?? (anilist?.episodes ? [anilist.episodes] : null),
    // Yayınlanan son bölüm ("Güncele gel"); sezon sayılarıyla aynı kaynaktan.
    aired: tmdb?.season_episodes ? tmdb.aired : (anilist?.aired ?? null),
    episodes: tmdb?.episodes ?? anilist?.episodes ?? null,
    // Manga / novel: AniList'in en güncel bölüm, cilt ve yayın durumu bilgisi (devam eden serilerde sayı boş).
    ...(isReadSeries(media.type) && anilist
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
            : (meta.authors ?? []),
          publish_status: comic.publishStatus,
        }
      : {}),
    anilist_id: anilistId ?? meta.anilist_id ?? null,
    // Steam inceleme özeti: yanıt yoksa eskisi kalır (gece işi steam-reviews de tazeler).
    ...(steamReviews ? { steam_reviews: steamReviews, steam_reviews_checked_at: new Date().toISOString() } : {}),
    detail_fetched_at: new Date().toISOString(),
    detail_version: DETAIL_VERSION,
  };
}

/** Türler: konusu dolu olan ilk kaynaktan; hiçbirinde yoksa kayıtlı olan kalır. */
export function pickGenres(current: string[], s: Sources): string[] {
  const candidates = [
    s.tmdb?.genres,
    s.anilist?.genres,
    s.igdbDetail?.genres,
    s.steam?.genres,
    s.book?.subjects,
    s.article?.topics,
    s.music?.genres,
    s.podcast?.genres,
    s.comic?.genres,
    s.ytFresh?.genres,
    s.ytChannelGenres,
  ];
  return candidates.find((g) => g?.length) ?? current;
}

/** Kaydın sütunları (ad, kapak, yıl): yalnızca kaynağı daha iyi bilen türlerde değişir. */
export function catalogColumns(media: Media, s: Sources): Record<string, unknown> {
  const { tmdb, anilist, steam, music, podcast, comic, comicApple, ytFresh } = s;
  return {
    // Animede başlık AniList'ten (İngilizce/romaji + Japonca).
    ...(anilist ? { title: anilist.title, original_title: anilist.originalTitle } : {}),
    // Yalnızca AniList'te olan kayıtlarda poster/yıl da oradan gelir.
    ...(tmdb
      ? {}
      : {
          poster_url: anilist?.posterUrl ?? media.poster_url,
          year: anilist?.year ?? steam?.year ?? music?.year ?? comic?.yearBegan ?? podcast?.startYear ?? media.year,
          ...(comicApple ? { poster_url: comicApple.poster_url ?? media.poster_url } : {}),
          ...(ytFresh
            ? {
                title: ytFresh.title,
                original_title: ytFresh.original_title,
                poster_url: ytFresh.poster_url ?? media.poster_url,
              }
            : {}),
        }),
  };
}
