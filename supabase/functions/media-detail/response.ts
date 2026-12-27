// Kayıttan uygulamanın beklediği yanıt (packages/shared MediaDetail). Ağ ya da veritabanı yok.

import { todayTr } from "../_shared/dates.ts";
import { lastAired, nextAiring } from "../_shared/episodes.ts";
import { displayTitles, L, lang } from "../_shared/i18n.ts";
import type { GamePrices } from "../_shared/itad.ts";
import type { SteamReviews } from "../_shared/steam.ts";
import { GLOBAL, num, str, type Media, type Meta } from "./common.ts";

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

function sourceNames(media: Media, meta: Meta): string[] {
  return [
    ...(meta.tmdb_id ? ["tmdb", "justwatch"] : []),
    ...(meta.anilist_id ? ["anilist"] : []),
    ...(meta.steam_appid ? ["steam"] : []),
    ...(meta.igdb_id ? ["igdb"] : []),
    ...(meta.ol_work_id ? ["openlibrary"] : []),
    ...(meta.isbndb_isbn ? ["isbndb"] : []),
    ...(meta.openalex_id ? ["openalex"] : []),
    ...(meta.apple_music_id ? ["applemusic"] : []),
    ...(meta.itunes_id ? [media.type === "audiobook" ? "applebooks" : "itunes"] : []),
    ...(meta.apple_book_id ? ["applecomics"] : []),
    ...(meta.gcd_id ? ["gcd"] : []),
    ...(media.type === "youtube" ? ["youtube"] : []),
  ];
}

/** Kaynağa geri bağlantı (Open Library, AniList, GCD bunu istiyor). */
function sourceLinks(media: Media, meta: Meta): Record<string, string> {
  return {
    ...(typeof meta.ol_work_id === "string" ? { openlibrary: `https://openlibrary.org/works/${meta.ol_work_id}` } : {}),
    ...(typeof meta.anilist_id === "number"
      ? { anilist: `https://anilist.co/${media.type === "anime" ? "anime" : "manga"}/${meta.anilist_id}` }
      : {}),
    ...(typeof meta.gcd_id === "number" ? { gcd: `https://www.comics.org/series/${meta.gcd_id}/` } : {}),
  };
}

interface Availability {
  provider: string;
  kind: string;
  provider_logo_url: string | null;
  url: string | null;
  price: number | null;
  currency: string | null;
  country: string;
}

export interface ResponseInput {
  media: Media;
  meta: Meta;
  genres: string[];
  /** Kaydın güncel sütunları (ayrıntı tazelenince değişmiş olabilir). */
  fresh: Pick<Media, "title" | "original_title" | "poster_url" | "year"> | null;
  /** İngilizce katman (yalnızca İngilizce kullanıcıda). */
  en: Meta | null;
  avail: Availability[] | null;
  storePrices: GamePrices | null;
  /** Momenta kullanıcılarının ortalaması. */
  rating: unknown;
}

export function buildResponse({ media, meta, genres, fresh, en, avail, storePrices, rating }: ResponseInput) {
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
        en && "original_title" in en ? str(en.original_title) : (fresh?.original_title ?? media.original_title);
      return en?.title && sub === en.title ? null : sub;
    })(),
    metadata: meta,
  });

  return {
    id: media.id,
    type: media.type,
    title: names.title,
    originalTitle: names.originalTitle,
    year: fresh?.year ?? media.year,
    posterUrl: str(en?.poster_url) ?? fresh?.poster_url ?? media.poster_url,
    genres,
    // Türkçe arayüzde kitabın Türkçe tanıtımı (ISBNdb) Open Library'nin çoğu İngilizce özetinden önce gelir.
    overview: str(en?.overview) ?? (lang() === "en" ? null : str(meta.isbndb_overview)) ?? str(meta.overview),
    // Sizden gelenler eseri: uygulamada eser sayfasına bağlantı.
    creationId: str(meta.creation_id),
    tagline: en ? str(en.tagline) : str(meta.tagline),
    backdropUrl: str(meta.backdrop_url),
    runtimeMinutes: num(meta.runtime_minutes),
    seasons: num(meta.seasons),
    episodes: num(meta.episodes),
    voteAverage: num(meta.vote_average),
    // Momenta kullanıcılarının ortalaması (en az 5 oy, gizli hesaplar hariç); kaynağın puanından ayrı gösterilir.
    momentaRating: rating,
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
    sources: sourceNames(media, meta),
    sourceLinks: sourceLinks(media, meta),
    storePrices: (storePrices?.deals ?? []).slice(0, 10),
    priceLow: storePrices?.lowCents != null ? { cents: storePrices.lowCents, currency: storePrices.lowCurrency } : null,
  };
}
