// TMDB istemcisi — yalnızca Edge Function'larda çalışır, token telefona gitmez.

import { tooOften, type Aired } from "./episodes.ts";
import { episodeKind, episodeLabel, markEpisodes } from "./episodes.ts";
import { L, lang, region, tmdbLanguage } from "./i18n.ts";
import { apostropheOnlyMatch, nameMatchScore, titleMatchScore } from "./text.ts";
import { providerAlert } from "./provider-alert.ts";

const TMDB_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w342";
const ANIMATION_GENRE = 16;

// TMDB tür kimliklerinin Türkçe karşılıkları (film + dizi).
const GENRES_TR: Record<number, string> = {
  28: "Aksiyon",
  12: "Macera",
  16: "Animasyon",
  35: "Komedi",
  80: "Suç",
  99: "Belgesel",
  18: "Dram",
  10751: "Aile",
  14: "Fantastik",
  36: "Tarih",
  27: "Korku",
  10402: "Müzik",
  9648: "Gizem",
  10749: "Romantik",
  878: "Bilim Kurgu",
  10770: "TV Filmi",
  53: "Gerilim",
  10752: "Savaş",
  37: "Western",
  10759: "Aksiyon & Macera",
  10762: "Çocuk",
  10763: "Haber",
  10764: "Reality",
  10765: "Bilim Kurgu & Fantastik",
  10766: "Pembe Dizi",
  10767: "Talk Show",
  10768: "Savaş & Politik",
};

export interface TmdbResult {
  id: number;
  department?: string;
  media_type: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
  overview?: string;
  popularity?: number;
  vote_average?: number;
  vote_count?: number;
}

export interface CatalogItem {
  external_id: string;
  type:
    | "movie"
    | "tv"
    | "anime"
    | "manga"
    | "novel"
    | "game"
    | "book"
    | "article"
    | "music"
    | "podcast"
    | "audiobook"
    | "comic"
    | "youtube";
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
  genres: string[];
  metadata: Record<string, unknown>;
}

/** Japon yapımı animasyonları "anime" olarak sınıflandırır. */
function isAnime(r: TmdbResult): boolean {
  const genres = r.genre_ids ?? [];
  const japanese = r.original_language === "ja" || (r.origin_country ?? []).includes("JP");
  return genres.includes(ANIMATION_GENRE) && japanese;
}

/** Latin alfabesiyle mi yazılmış? (Japonca/Korece/Kiril orijinal başlıkları ayırmak için) */
export const isLatin = (s: string) => /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u.test(s);

/**
 * Gösterilecek başlık: orijinal adı Latin alfabesindeyse onu kullan ("Inception", "Hunter x Hunter"),
 * değilse Türkçe adı ("Avcı x Avcı" yerine AniList'in İngilizce adı ayrıca eşleştirmede gelir).
 * İkinci satırda diğer ad gösterilir.
 */
export function pickTitles(
  localTitle: string,
  originalTitle: string | null,
): { title: string; subtitle: string | null } {
  if (originalTitle && isLatin(originalTitle)) {
    return { title: originalTitle, subtitle: localTitle !== originalTitle ? localTitle : null };
  }
  return { title: localTitle, subtitle: originalTitle };
}

export function toCatalogItem(r: TmdbResult): CatalogItem {
  const date = r.release_date || r.first_air_date || "";
  const genreIds = r.genre_ids ?? [];
  const localTitle = r.title ?? r.name ?? "";
  const origTitle = r.original_title ?? r.original_name ?? null;
  const { title, subtitle } = pickTitles(localTitle, origTitle);
  // İçerik adı tercihi için (i18n.ts shownTitle): Latin alfabesindeki orijinal ad ve istek dilindeki yerel ad.
  const names = {
    ...(origTitle && isLatin(origTitle) ? { orig_title: origTitle } : {}),
    ...(localTitle && localTitle !== title ? { local_title: localTitle } : {}),
  };
  return {
    external_id: `${r.media_type}:${r.id}`,
    type: isAnime(r) ? "anime" : (r.media_type as "movie" | "tv"),
    title,
    original_title: subtitle,
    year: date ? Number(date.slice(0, 4)) : null,
    poster_url: r.poster_path ? `${IMAGE_BASE}${r.poster_path}` : null,
    genres: genreIds.map((id) => GENRES_TR[id]).filter(Boolean),
    metadata: {
      tmdb_id: r.id,
      tmdb_type: r.media_type,
      overview: r.overview ?? null,
      popularity: r.popularity ?? null,
      vote_average: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
      vote_count: r.vote_count ?? 0,
      ...(lang() === "en" ? { orig_title: names.orig_title } : names),
      // İngilizce istekten geldiyse: upsert_media_batch var olan kaydın Türkçe adını / kapağını ezmez, bunu
      // metadata.en'e yazar (İngilizce kullanıcıya bu gösterilir).
      ...(lang() === "en"
        ? {
            _lang: "en",
            en: {
              title,
              original_title: subtitle,
              poster_url: r.poster_path ? `${IMAGE_BASE}${r.poster_path}` : null,
              overview: r.overview ?? null,
              ...(names.local_title ? { local_title: names.local_title } : {}),
            },
          }
        : {}),
    },
  };
}

/**
 * İngilizce katman (detay sayfası): ad, kapak, özet, slogan. Ad aramadaki kuralla (pickTitles) seçilir: orijinal ad
 * Latin alfabesindeyse o, değilse İngilizce ad; diğeri ikinci satır. Ham İngilizce ad local_title'da (İçerik adları).
 */
export async function tmdbLocalized(
  type: "movie" | "tv",
  id: number,
): Promise<{
  title: string | null;
  original_title: string | null;
  local_title?: string;
  poster_url: string | null;
  overview: string | null;
  tagline: string | null;
}> {
  const d = await tmdbGet<
    TmdbDetail & {
      title?: string;
      name?: string;
      original_title?: string;
      original_name?: string;
      poster_path?: string | null;
    }
  >(`/${type}/${id}`, {
    language: "en-US",
  });
  const local = d.title ?? d.name ?? null;
  const picked = local ? pickTitles(local, d.original_title ?? d.original_name ?? null) : null;
  return {
    title: picked?.title ?? null,
    original_title: picked?.subtitle ?? null,
    ...(local && picked && local !== picked.title ? { local_title: local } : {}),
    poster_url: d.poster_path ? `${IMAGE_BASE}${d.poster_path}` : null,
    overview: d.overview?.trim() || null,
    tagline: d.tagline?.trim() || null,
  };
}

export interface TmdbSearchItem {
  item: CatalogItem;
  /** Eşleştirme için tüm başlıklar (yerel + orijinal). */
  titles: string[];
  year: number | null;
  score: number;
}

/** `kind`: yalnızca film ya da yalnızca dizi aranırsa o uca gidilir; 20 sonucun hepsi istenen türden olur. */
export async function searchTmdb(query: string, kind: "multi" | "movie" | "tv" = "multi"): Promise<TmdbSearchItem[]> {
  const data = await tmdbGet<{ results: TmdbResult[] }>(`/search/${kind}`, {
    query,
    language: tmdbLanguage(),
    include_adult: "false",
    page: "1",
  });

  return data.results
    // Tek tür uçları media_type döndürmez.
    .map((r) => (kind === "multi" ? r : { ...r, media_type: kind }))
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r, index) => {
      const item = toCatalogItem(r);
      const titles = [r.title, r.name, r.original_title, r.original_name].filter((t): t is string => !!t);
      return { item, titles, year: item.year, score: relevance(r, titles, query, index) };
    });
}

/**
 * TMDB'nin sırası çoğu zaman karışık geliyor (az bilinen yapımlar üstte).
 * Basit alaka puanı: başlık eşleşmesi + oy sayısı (ne kadar bilindiği) + TMDB'nin kendi sırası.
 */
function relevance(r: TmdbResult, titles: string[], query: string, index: number): number {
  // Oy sayısı logaritmik: 10 oy ≈ 1, 1.000 oy ≈ 3, 30.000 oy ≈ 4.5
  // Yalnızca kesme işareti silinince eşleşen başlık ("d'une" → "dune") yanlış eşleşme: alta it.
  const falseHit = apostropheOnlyMatch(titles, query) ? 3 : 0;
  return titleMatchScore(titles, query) + Math.log10((r.vote_count ?? 0) + 1) - index * 0.05 - falseHit;
}

// ---------------------------------------------------------------------------
// Detay + "nerede izlenir"

const LOGO_BASE = "https://image.tmdb.org/t/p/w92";
const BACKDROP_BASE = "https://image.tmdb.org/t/p/w780";
const PROFILE_BASE = "https://image.tmdb.org/t/p/w185";

interface TmdbProvider {
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}

interface TmdbEpisodeRef {
  air_date?: string | null;
  season_number: number;
  episode_number: number;
}

/** Özel bölümler (0. sezon) sayılmaz. */
function airedOf(d: TmdbDetail): Aired | null {
  const l = d.last_episode_to_air;
  const n = d.next_episode_to_air;
  const aired: Aired = {
    last: l && l.season_number > 0 ? { season: l.season_number, episode: l.episode_number } : null,
    next:
      n?.air_date && n.season_number > 0
        ? { season: n.season_number, episode: n.episode_number, date: n.air_date }
        : null,
  };
  return aired.last || aired.next ? aired : null;
}

interface TmdbDetail {
  last_episode_to_air?: TmdbEpisodeRef | null;
  next_episode_to_air?: TmdbEpisodeRef | null;
  title?: string;
  name?: string;
  overview?: string;
  tagline?: string;
  backdrop_path?: string | null;
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_seasons?: number;
  seasons?: { season_number: number; episode_count: number }[];
  number_of_episodes?: number;
  vote_average?: number;
  genres?: { id: number; name: string }[];
  credits?: {
    cast?: { id: number; name: string; character?: string; profile_path?: string | null }[];
    crew?: { id: number; name: string; job: string }[];
  };
  created_by?: { id: number; name: string }[];
  "watch/providers"?: {
    results: Record<
      string,
      {
        link?: string;
        flatrate?: TmdbProvider[];
        free?: TmdbProvider[];
        ads?: TmdbProvider[];
        rent?: TmdbProvider[];
        buy?: TmdbProvider[];
      }
    >;
  };
}

export interface TmdbDetailResult {
  overview: string | null;
  tagline: string | null;
  backdrop_url: string | null;
  runtime_minutes: number | null;
  seasons: number | null;
  /** Sezon başına bölüm sayısı (özel bölümler / 0. sezon hariç). */
  season_episodes: number[] | null;
  /** Dizi: yayınlanan son bölüm ve sıradaki. */
  aired: Aired | null;
  episodes: number | null;
  vote_average: number | null;
  genres: string[];
  cast: { personId: string; name: string; character: string | null; photoUrl: string | null }[];
  /** Filmde yönetmen(ler), dizide yaratıcı(lar). */
  directors: { personId: string; name: string }[];
  watch_link: string | null;
  providers: {
    provider: string;
    kind: "stream" | "free" | "rent" | "buy";
    logo_url: string | null;
    display_priority: number;
  }[];
}

async function tmdbGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const token = Deno.env.get("TMDB_API_READ_TOKEN");
  if (!token) throw new Error("TMDB_API_READ_TOKEN tanımlı değil");
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  await providerAlert("tmdb", res);
  if (!res.ok) throw new Error(`TMDB hatası: ${res.status}`);
  return (await res.json()) as T;
}

type ProviderRegion = {
  link?: string;
  flatrate?: TmdbProvider[];
  free?: TmdbProvider[];
  ads?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
};

/** Bir ülkenin platform listesini tek biçime çevirir (abonelik, ücretsiz, kiralık, satın alma). */
function parseProviders(region: ProviderRegion | undefined): TmdbDetailResult["providers"] {
  const providers: TmdbDetailResult["providers"] = [];
  const add = (list: TmdbProvider[] | undefined, kind: TmdbDetailResult["providers"][number]["kind"]) => {
    for (const p of list ?? []) {
      // Aynı platform hem "free" hem "ads" altında gelebilir — tekrarı engelle.
      if (providers.some((x) => x.provider === p.provider_name && x.kind === kind)) continue;
      providers.push({
        provider: p.provider_name,
        kind,
        logo_url: p.logo_path ? `${LOGO_BASE}${p.logo_path}` : null,
        display_priority: p.display_priority,
      });
    }
  };
  add(region?.flatrate, "stream");
  add(region?.free, "free");
  add(region?.ads, "free");
  add(region?.rent, "rent");
  add(region?.buy, "buy");
  return providers;
}

/** Yalnızca Türkiye platformları ("platforma geldi" uyarısı için; detaydan çok daha hafif). */
export async function tmdbProviders(
  type: "movie" | "tv",
  id: number,
  country = "TR",
): Promise<{ providers: TmdbDetailResult["providers"]; link: string | null }> {
  const d = await tmdbGet<{ results?: Record<string, ProviderRegion> }>(`/${type}/${id}/watch/providers`, {});
  const region = d.results?.[country];
  return { providers: parseProviders(region), link: region?.link ?? null };
}

export async function getTmdbDetail(type: "movie" | "tv", id: number, country = "TR"): Promise<TmdbDetailResult> {
  // Önbellek (media_items.metadata) Türkçe tutulur; İngilizce katman tmdbLocalized ile ayrıca.
  const d = await tmdbGet<TmdbDetail>(`/${type}/${id}`, {
    language: "tr-TR",
    append_to_response: "watch/providers,credits",
  });

  // Türkçe özet yoksa İngilizcesini kullan.
  let overview = d.overview?.trim() || null;
  if (!overview) {
    const en = await tmdbGet<TmdbDetail>(`/${type}/${id}`, { language: "en-US" });
    overview = en.overview?.trim() || null;
  }

  const region = d["watch/providers"]?.results?.[country];
  const providers = parseProviders(region);

  return {
    overview,
    tagline: d.tagline?.trim() || null,
    backdrop_url: d.backdrop_path ? `${BACKDROP_BASE}${d.backdrop_path}` : null,
    runtime_minutes: d.runtime ?? d.episode_run_time?.[0] ?? null,
    seasons: d.number_of_seasons ?? null,
    season_episodes: d.seasons
      ? d.seasons
          .filter((x) => x.season_number > 0 && x.episode_count > 0)
          .sort((a, b) => a.season_number - b.season_number)
          .map((x) => x.episode_count)
      : null,
    aired: airedOf(d),
    episodes: d.number_of_episodes ?? null,
    vote_average: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
    genres: (d.genres ?? []).map((g) => g.name),
    cast: (d.credits?.cast ?? []).slice(0, 10).map((c) => ({
      personId: `tmdb:${c.id}`,
      name: c.name,
      character: c.character || null,
      photoUrl: c.profile_path ? `${PROFILE_BASE}${c.profile_path}` : null,
    })),
    directors: (type === "movie" ? (d.credits?.crew ?? []).filter((c) => c.job === "Director") : (d.created_by ?? []))
      .slice(0, 3)
      .map((c) => ({ personId: `tmdb:${c.id}`, name: c.name })),
    watch_link: region?.link ?? null,
    providers,
  };
}

// ---------------------------------------------------------------------------
// Kişiler (oyuncu, yönetmen, senarist)

// TMDB bölümü → görünen rol (isteğin dilinde).
const DEPARTMENT: Record<string, [string, string]> = {
  Acting: ["Oyuncu", "Actor"],
  Directing: ["Yönetmen", "Director"],
  Writing: ["Senarist", "Writer"],
  Production: ["Yapımcı", "Producer"],
  Sound: ["Müzik", "Music"],
  Camera: ["Görüntü Yönetmeni", "Cinematographer"],
  Editing: ["Kurgu", "Editor"],
  Creator: ["Yaratıcı", "Creator"],
};
const departmentLabel = (d: string | undefined): string | null => {
  const pair = DEPARTMENT[d ?? ""];
  return pair ? L(pair[0], pair[1]) : null;
};
const FILM_TV = () => L("Sinema", "Film & TV");

export interface PersonResult {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  knownFor: string | null;
  score: number;
}

export async function searchTmdbPeople(query: string): Promise<PersonResult[]> {
  const data = await tmdbGet<{
    results: {
      id: number;
      name: string;
      known_for_department?: string;
      popularity?: number;
      profile_path?: string | null;
      known_for?: { title?: string; name?: string }[];
    }[];
  }>("/search/person", { query, language: tmdbLanguage(), include_adult: "false" });
  return (
    data.results
      // Yalnızca adı gerçekten eşleşen ve az da olsa tanınan kişiler.
      .filter((p) => nameMatchScore(p.name, query) > 0 && (p.popularity ?? 0) >= 1.5)
      .slice(0, 4)
      .map((p) => ({
        id: `tmdb:${p.id}`,
        name: p.name,
        role: departmentLabel(p.known_for_department) ?? FILM_TV(),
        photoUrl: p.profile_path ? `${PROFILE_BASE}${p.profile_path}` : null,
        knownFor:
          (p.known_for ?? [])
            .map((k) => k.title ?? k.name)
            .filter(Boolean)
            .slice(0, 3)
            .join(", ") || null,
        // Ad eşleşmesi + tanınırlık. Kişiler eserlerden ayrı listelendiği için aynı ölçekte olması gerekmez.
        score: nameMatchScore(p.name, query) + Math.log10((p.popularity ?? 0) * 100 + 1),
      }))
  );
}

export interface PersonGroup {
  /** Dilden bağımsız anahtar (gece işleri başlığa değil buna bakar). */
  key: string;
  title: string;
  items: { item: CatalogItem; credit: string | null }[];
}

export interface TmdbPersonDetail {
  name: string;
  role: string;
  photoUrl: string | null;
  bio: string | null;
  born: string | null;
  groups: PersonGroup[];
}

// Talk show, haber, reality gibi "kendisi olarak" katıldığı yapımları gösterme.
const NOISE_GENRES = new Set([10763, 10764, 10767]);

export async function getTmdbPerson(id: number): Promise<TmdbPersonDetail> {
  type Credit = TmdbResult & { character?: string; job?: string; vote_count?: number };
  const d = await tmdbGet<{
    name: string;
    biography?: string;
    birthday?: string | null;
    place_of_birth?: string | null;
    profile_path?: string | null;
    known_for_department?: string;
    combined_credits: { cast: Credit[]; crew: Credit[] };
  }>(`/person/${id}`, { language: tmdbLanguage(), append_to_response: "combined_credits" });

  let bio = d.biography?.trim() || null;
  if (!bio) {
    const en = await tmdbGet<{ biography?: string }>(`/person/${id}`, { language: "en-US" });
    bio = en.biography?.trim() || null;
  }

  const usable = (c: Credit) =>
    (c.media_type === "movie" || c.media_type === "tv") &&
    !(c.genre_ids ?? []).some((g) => NOISE_GENRES.has(g)) &&
    !/^(self|himself|herself|kendisi)\b/i.test(c.character ?? "");

  const group = (
    key: string,
    title: string,
    credits: Credit[],
    creditOf: (c: Credit) => string | null,
  ): PersonGroup => {
    const seen = new Map<string, { item: CatalogItem; credit: string | null; votes: number }>();
    for (const c of credits.filter(usable)) {
      const item = toCatalogItem(c);
      const prev = seen.get(item.external_id);
      const credit = creditOf(c);
      if (prev) {
        // Aynı yapımda birden çok görev (ör. yazar + yönetmen) → birleştir.
        if (credit && prev.credit && !prev.credit.includes(credit)) prev.credit += `, ${credit}`;
        continue;
      }
      seen.set(item.external_id, { item, credit, votes: c.vote_count ?? 0 });
    }
    const items = [...seen.values()].sort((a, b) => b.votes - a.votes).slice(0, 60);
    return { key, title, items: items.map(({ item, credit }) => ({ item, credit })) };
  };

  const crew = d.combined_credits.crew;
  const groups = [
    group(
      "Directing",
      L("Yönetmen", "Director"),
      crew.filter((c) => c.job === "Director"),
      () => null,
    ),
    group("Acting", L("Oyuncu", "Actor"), d.combined_credits.cast, (c) => c.character?.trim() || null),
    group(
      "Writing",
      L("Senarist", "Writer"),
      crew.filter((c) => c.department === "Writing"),
      (c) =>
        c.job === "Novel"
          ? L("Roman", "Novel")
          : c.job === "Screenplay"
            ? L("Senaryo", "Screenplay")
            : c.job === "Writer"
              ? L("Yazar", "Writer")
              : (c.job ?? null),
    ),
    group(
      "Production",
      L("Yapımcı", "Producer"),
      crew.filter((c) => c.job === "Producer" || c.job === "Executive Producer"),
      (c) => (c.job === "Executive Producer" ? L("Yönetici yapımcı", "Executive producer") : null),
    ),
  ].filter((g) => g.items.length > 0);

  // En çok bilinen alanı öne al (ör. Nolan için Yönetmen, DiCaprio için Oyuncu).
  const main = d.known_for_department;
  groups.sort((a, b) => (a.key === main ? -1 : b.key === main ? 1 : 0));

  return {
    name: d.name,
    role: departmentLabel(main) ?? FILM_TV(),
    photoUrl: d.profile_path ? `${PROFILE_BASE}${d.profile_path}` : null,
    bio,
    born: [d.birthday, d.place_of_birth].filter(Boolean).join(" · ") || null,
    groups,
  };
}

// ---------------------------------------------------------------------------
// Vitrin listeleri

/** Türkiye'de vizyondaki filmler (popülerliğe göre). */
export async function tmdbNowPlaying(): Promise<CatalogItem[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>("/movie/now_playing", {
    language: tmdbLanguage(),
    region: region(),
  });
  return d.results
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
    .map((r) => toCatalogItem({ ...r, media_type: "movie" }));
}

/** Bu haftanın popüler dizileri (animeler hariç; onlar AniList rafında). */
export async function tmdbTrendingTv(): Promise<CatalogItem[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>("/trending/tv/week", { language: tmdbLanguage() });
  return d.results.map((r) => toCatalogItem({ ...r, media_type: "tv" })).filter((i) => i.type === "tv");
}

/** TMDB "bunu sevenler şunları da sevdi" (öneri motoru için). */
export async function tmdbRecommendations(type: "movie" | "tv", id: number): Promise<CatalogItem[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>(`/${type}/${id}/recommendations`, { language: tmdbLanguage() });
  return d.results
    .filter((r) => (r.vote_count ?? 0) >= 50)
    .slice(0, 10)
    .map((r) => toCatalogItem({ ...r, media_type: type }));
}

// ---------------------------------------------------------------------------
// İçe aktarma eşleştirmesi (Netflix / Letterboxd / IMDb dosyaları)

/** IMDb kimliğinden (tt…) birebir TMDB kaydı. */
export async function tmdbFindImdb(imdbId: string): Promise<CatalogItem | null> {
  const d = await tmdbGet<{ movie_results: TmdbResult[]; tv_results: TmdbResult[] }>(`/find/${imdbId}`, {
    external_source: "imdb_id",
    language: tmdbLanguage(),
  });
  const movie = d.movie_results[0];
  if (movie) return toCatalogItem({ ...movie, media_type: "movie" });
  const tv = d.tv_results[0];
  return tv ? toCatalogItem({ ...tv, media_type: "tv" }) : null;
}

/** Ad (+ varsa yıl) ile en iyi film/dizi eşleşmesi; başlık tutmuyorsa null. */
export async function tmdbMatch(
  title: string,
  year: number | null,
  kind: "movie" | "tv" | "any",
): Promise<CatalogItem | null> {
  const kinds: ("movie" | "tv")[] = kind === "any" ? ["movie", "tv"] : [kind];
  const all = (
    await Promise.all(
      kinds.map((k) =>
        tmdbGet<{ results: TmdbResult[] }>(`/search/${k}`, {
          query: title,
          language: tmdbLanguage(),
          ...(year ? { [k === "movie" ? "year" : "first_air_date_year"]: String(year) } : {}),
        }).then((r) => r.results.slice(0, 5).map((x) => ({ ...x, media_type: k }))),
      ),
    )
  ).flat();
  let best: { r: TmdbResult; score: number } | null = null;
  for (const [i, r] of all.entries()) {
    const titles = [r.title, r.name, r.original_title, r.original_name];
    const match = titleMatchScore(titles, title);
    if (match === 0) continue;
    const y = Number((r.release_date || r.first_air_date || "").slice(0, 4)) || null;
    const yearScore = year && y ? (Math.abs(y - year) <= 1 ? 1 : -1) : 0;
    const score = match + yearScore + Math.log10((r.vote_count ?? 0) + 1) * 0.3 - i * 0.05;
    if (!best || score > best.score) best = { r, score };
  }
  return best ? toCatalogItem(best.r) : null;
}

// ---------------------------------------------------------------------------
// Takvim: yaklaşan çıkışlar

export interface UpcomingEvent {
  kind: "release" | "episode" | "season";
  date: string; // YYYY-MM-DD
  label: string;
}

/** Film: Türkiye vizyon / dijital çıkışı (yoksa genel çıkış). Dizi: sıradaki bölüm ya da yeni sezon. */
export async function tmdbUpcoming(type: "movie" | "tv", id: number): Promise<UpcomingEvent[]> {
  if (type === "movie") {
    const d = await tmdbGet<{
      release_date?: string;
      release_dates?: { results: { iso_3166_1: string; release_dates: { release_date: string; type: number }[] }[] };
    }>(`/movie/${id}`, { append_to_response: "release_dates" });
    const tr = d.release_dates?.results.find((r) => r.iso_3166_1 === "TR")?.release_dates ?? [];
    const out: UpcomingEvent[] = [];
    const theatrical = tr.find((r) => r.type === 3 || r.type === 2);
    const digital = tr.find((r) => r.type === 4);
    if (theatrical)
      out.push({ kind: "release", date: theatrical.release_date.slice(0, 10), label: "Türkiye'de vizyonda" });
    if (digital) out.push({ kind: "release", date: digital.release_date.slice(0, 10), label: "Dijitalde" });
    if (out.length === 0 && d.release_date) out.push({ kind: "release", date: d.release_date, label: "Çıkış" });
    return out;
  }
  const d = await tmdbGet<{
    first_air_date?: string;
    next_episode_to_air?: { air_date?: string; season_number: number; episode_number: number; name?: string } | null;
  }>(`/tv/${id}`, { language: tmdbLanguage() });
  const n = d.next_episode_to_air;
  if (!n?.air_date) {
    // Bölüm takvimi henüz yok ama ilk yayın günü belli olan yeni diziler.
    return d.first_air_date ? [{ kind: "season", date: d.first_air_date, label: "Yayına başlıyor" }] : [];
  }
  // Sezonun önümüzdeki 90 gündeki bölümleri; günlük dizilerde yalnızca başlangıç / ara / dönüş / final (episodes.ts).
  try {
    const season = await tmdbGet<{ episodes?: { air_date?: string | null; episode_number: number }[] }>(
      `/tv/${id}/season/${n.season_number}`,
      { language: tmdbLanguage() },
    );
    const from = n.air_date;
    const to = new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10);
    const dated = (season.episodes ?? []).filter((e) => e.air_date);
    const eps = dated
      .filter((e) => e.air_date! >= from && e.air_date! <= to)
      .map((e) => ({ date: e.air_date!, season: n.season_number, episode: e.episode_number }));
    const last = dated[dated.length - 1];
    const finale =
      last && (season.episodes ?? []).at(-1)?.episode_number === last.episode_number && last.air_date! <= isoDay(180)
        ? { date: last.air_date!, season: n.season_number, episode: last.episode_number }
        : null;
    if (eps.length) {
      return markEpisodes(eps, finale)
        .slice(0, 14)
        .map((e) => ({ kind: episodeKind(e), date: e.date, label: episodeLabel(e) }));
    }
  } catch {
    // sezon ayrıntısı alınamadı: yalnızca sıradaki bölüm
  }
  return [
    n.episode_number === 1
      ? { kind: "season", date: n.air_date, label: `${n.season_number}. sezon başlıyor` }
      : { kind: "episode", date: n.air_date, label: `${n.season_number}. sezon ${n.episode_number}. bölüm` },
  ];
}

export interface TmdbImage {
  url: string;
  aspect: number;
}

/** İçeriğin sahne kareleri (backdrop): meme yapıcı için, en fazla 30. Dilsiz kareler önce (yazısız sahne). */
export async function tmdbBackdrops(type: "movie" | "tv", id: number): Promise<TmdbImage[]> {
  const data = await tmdbGet<{ backdrops?: { file_path: string; aspect_ratio: number; iso_639_1: string | null }[] }>(
    `/${type}/${id}/images`,
    { include_image_language: "null,tr,en" },
  );
  return (data.backdrops ?? [])
    .sort((a, b) => Number(a.iso_639_1 !== null) - Number(b.iso_639_1 !== null))
    .slice(0, 30)
    .map((b) => ({ url: `https://image.tmdb.org/t/p/w780${b.file_path}`, aspect: b.aspect_ratio }));
}

// ---------------------------------------------------------------------------
// Yakında gelecekler

const isoDay = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400_000).toISOString().slice(0, 10);

/** Önümüzdeki 6 ayda vizyona girecek en popüler filmler. */
export async function tmdbUpcomingMovies(): Promise<CatalogItem[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>("/discover/movie", {
    language: tmdbLanguage(),
    sort_by: "popularity.desc",
    "primary_release_date.gte": isoDay(1),
    "primary_release_date.lte": isoDay(180),
    include_adult: "false",
  });
  return d.results.map((r) => {
    const item = toCatalogItem({ ...r, media_type: "movie" });
    if (r.release_date) item.metadata.release_date = r.release_date;
    return item;
  });
}

/** Önümüzdeki 6 ayda başlayacak en popüler yeni diziler (animeler AniList rafında). */
export async function tmdbUpcomingTv(): Promise<CatalogItem[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>("/discover/tv", {
    language: tmdbLanguage(),
    sort_by: "popularity.desc",
    "first_air_date.gte": isoDay(1),
    "first_air_date.lte": isoDay(180),
    include_adult: "false",
  });
  return d.results
    .map((r) => {
      const item = toCatalogItem({ ...r, media_type: "tv" });
      if (r.first_air_date) item.metadata.release_date = r.first_air_date;
      return item;
    })
    .filter((i) => i.type === "tv");
}

// ---------------------------------------------------------------------------
// Takvim: o gün / o hafta çıkanlar

/** Bir günde çıkan: içerik, günü ve nasıl çıktığı. */
export interface DatedRelease {
  item: CatalogItem;
  date: string;
  label: "theater" | "digital" | "series" | "season" | "release" | "episode" | "finale" | "new";
  /** Yeni bölüm ve finalde bölüm numarası. */
  episode?: number;
  season?: number;
  /** Videonun adı (YouTube). */
  detail?: string;
}

/**
 * Bir günde Türkiye'de vizyona ("theater") ya da dijitale ("digital") çıkan popüler filmler. Liste yanıtındaki tarih
 * filmin genel çıkış tarihi olabildiği için gün gün sorulur: tarih sorgunun kendisinden bilinir.
 */
export async function tmdbMoviesOn(date: string, label: "theater" | "digital"): Promise<DatedRelease[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>("/discover/movie", {
    language: tmdbLanguage(),
    sort_by: "popularity.desc",
    region: "TR",
    with_release_type: label === "digital" ? "4" : "2|3",
    "release_date.gte": date,
    "release_date.lte": date,
    include_adult: "false",
  });
  return d.results.map((r) => ({ item: toCatalogItem({ ...r, media_type: "movie" }), date, label }));
}

/** Haber ve sohbet programları: her gün bölümü çıktığı için listeyi doldurur. */
const DAILY_TV_GENRES = "10763|10767";

/** Dünya listesinde ayrıca elenenler: yarışma / gerçeklik ve günlük pembe diziler. */
const FILLER_TV_GENRES = `${DAILY_TV_GENRES}|10764|10766`;
/** "Bilinen dizi": bu kadar oyu olmayanın yeni bölümü gösterilmez (Türk dizilerinde aranmaz, TMDB'de az oylanıyorlar). */
const KNOWN_TV_VOTES = 200;
const MIN_NEW_TV_POPULARITY = 10;

interface TvSeason {
  season_number: number;
  air_date?: string | null;
}
interface TvEpisode {
  episode_number: number;
  air_date?: string | null;
  episode_type?: string | null;
}

/**
 * Aralıkta yayınlanan diziler (animeler hariç): ilk kez başlayanlar, bilinen dizilerin ve popüler Türk dizilerinin yeni
 * bölümleri, sezon başlangıçları ve finalleri.
 */
export async function tmdbTvAiring(from: string, to: string): Promise<DatedRelease[]> {
  const discover = async (p: Record<string, string>) =>
    (
      await tmdbGet<{ results: TmdbResult[] }>("/discover/tv", {
        language: tmdbLanguage(),
        sort_by: "popularity.desc",
        without_genres: DAILY_TV_GENRES,
        include_adult: "false",
        ...p,
      })
    ).results;
  const airing = { "air_date.gte": from, "air_date.lte": to };
  const [fresh, world, turkish] = await Promise.all([
    discover({ "first_air_date.gte": from, "first_air_date.lte": to }),
    discover({ ...airing, without_genres: FILLER_TV_GENRES, "vote_count.gte": String(KNOWN_TV_VOTES) }),
    discover({ ...airing, with_original_language: "tr" }),
  ]);
  const tvItem = (r: TmdbResult) => toCatalogItem({ ...r, media_type: "tv" });
  const series: DatedRelease[] = fresh
    .filter((r) => r.first_air_date && (r.original_language === "tr" || (r.popularity ?? 0) >= MIN_NEW_TV_POPULARITY))
    .map((r) => ({ item: tvItem(r), date: r.first_air_date!, label: "series" }));

  const older = [...new Map([...world.slice(0, 15), ...turkish.slice(0, 10)].map((r) => [r.id, r])).values()].filter(
    (r) => (r.first_air_date ?? "") < from && tvItem(r).type === "tv",
  );
  const episodes = await Promise.all(
    older.map((r) =>
      airedEpisodes(r.id, from, to)
        .then((l) => l.map((e): DatedRelease => ({ item: tvItem(r), ...e })))
        // Tek dizinin ayrıntısı alınamadı diye bütün liste düşmesin.
        .catch((e) => {
          console.warn(`Dizi bölümleri ${r.id}:`, e);
          return [];
        }),
    ),
  );
  return [...series, ...episodes.flat()].filter((x) => x.item.type === "tv");
}

/** Dizinin aralıktaki bölümleri, günde bir kayıt: sezon başlangıcı ve final, sıradan bölümden önce gelir. */
async function airedEpisodes(id: number, from: string, to: string): Promise<Omit<DatedRelease, "item">[]> {
  const language = tmdbLanguage();
  const { seasons } = await tmdbGet<{ seasons?: TvSeason[] }>(`/tv/${id}`, { language });
  const season = (seasons ?? [])
    .filter((s) => s.season_number > 0 && !!s.air_date && s.air_date <= to)
    .sort((a, b) => b.season_number - a.season_number)[0]?.season_number;
  if (!season) return [];
  const { episodes } = await tmdbGet<{ episodes?: TvEpisode[] }>(`/tv/${id}/season/${season}`, { language });
  // Günlük dizide yalnızca sezon başlangıcı ve final kalır (aynı gün topluca çıkan bölümler günlük sayılmaz).
  const daily = tooOften([...new Set((episodes ?? []).flatMap((e) => (e.air_date ? [e.air_date] : [])))]);
  const byDay = new Map<string, Omit<DatedRelease, "item">>();
  for (const e of episodes ?? []) {
    if (!e.air_date || e.air_date < from || e.air_date > to || byDay.get(e.air_date)?.label === "season") continue;
    if (daily && e.episode_number !== 1 && e.episode_type !== "finale") continue;
    byDay.set(
      e.air_date,
      e.episode_number === 1 && season > 1
        ? { date: e.air_date, label: "season", season }
        : { date: e.air_date, label: e.episode_type === "finale" ? "finale" : "episode", season, episode: e.episode_number },
    );
  }
  return [...byDay.values()];
}

/** Fragman (YouTube anahtarı): önce Türkçe, sonra İngilizce / dilsiz; resmî fragman > fragman > teaser. */
export async function tmdbTrailerKey(type: "movie" | "tv", id: number): Promise<string | null> {
  const d = await tmdbGet<{
    results?: { key: string; site: string; type: string; official?: boolean; iso_639_1?: string }[];
  }>(`/${type}/${id}/videos`, { include_video_language: "tr,en,null" });
  const yt = (d.results ?? []).filter((v) => v.site === "YouTube" && v.key);
  const rank = (v: (typeof yt)[number]) =>
    (v.type === "Trailer" ? 0 : v.type === "Teaser" ? 2 : 4) + (v.official ? 0 : 1) + (v.iso_639_1 === "tr" ? -0.5 : 0);
  return yt.sort((a, b) => rank(a) - rank(b))[0]?.key ?? null;
}

export interface TmdbVideo {
  key: string;
  /** trailer | clip | featurette */
  kind: "trailer" | "clip" | "featurette";
  name: string;
  /** Videonun dili (tr, en, ja…); bilinmiyorsa null. Fragman dil seçeneği için. */
  lang?: string | null;
  /** Türkçe fragmanda adından anlaşılan tür: dublaj ya da altyazılı (bilinmiyorsa null). */
  variant?: "dub" | "sub" | null;
  /** Dikey video (YouTube Shorts): oynatıcı kırpmasın, yazılar kesilmesin. */
  vertical?: boolean;
}

/** Fragman adından dublaj / altyazı ("Dublajlı Fragman", "Türkçe Alt Yazılı Resmi Fragman"). */
export function trailerVariant(name: string | undefined): "dub" | "sub" | null {
  if (!name) return null;
  if (/dubla/i.test(name)) return "dub";
  if (/alt\s?yaz/i.test(name)) return "sub";
  return null;
}

/** Fragman dil seçeneği için istenen video dilleri (orijinal dilli fragmanlar: Japonca, Korece…). */
const VIDEO_LANGS = "tr,en,ja,ko,zh,es,fr,de,it,null";

/**
 * Reels için videolar: dil başına en iyi fragman (önce Türkçe; sonra İngilizce ve orijinal dil) + en fazla 2 kesit
 * (Clip) + 1 kamera arkası / tanıtım (Featurette, BTS). Türkçe olanlar önce. İlk fragman varsayılan fragmandır.
 */
export async function tmdbReelVideos(type: "movie" | "tv", id: number): Promise<TmdbVideo[]> {
  // Videolar ve yapımın orijinal dili tek istekte (orijinal dil: başka dillere dublajlı fragmanları ayıklamak için).
  const d = await tmdbGet<{
    original_language?: string;
    videos?: {
      results?: { key: string; site: string; type: string; name?: string; official?: boolean; iso_639_1?: string }[];
    };
  }>(`/${type}/${id}`, { append_to_response: "videos", include_video_language: VIDEO_LANGS });
  const original = d.original_language ?? null;
  const yt = (d.videos?.results ?? []).filter((v) => v.site === "YouTube" && v.key);
  const score = (v: (typeof yt)[number]) => (v.official ? 0 : 1) + (v.iso_639_1 === "tr" ? -0.5 : 0);
  const byType = (types: string[]) => yt.filter((v) => types.includes(v.type)).sort((a, b) => score(a) - score(b));
  const out: TmdbVideo[] = [];
  const lang = (v: (typeof yt)[number]) => v.iso_639_1 ?? null;
  // Fragman dil grupları: Türkçe, İngilizce, yapımın orijinal dili (Japonca, Korece…). Başka dillere dublajlı
  // fragmanlar (Amerikan filminin Japonca fragmanı) alınmaz. Sıra: Türkçe, İngilizce, orijinal; ilki varsayılan.
  const group = (v: (typeof yt)[number]) => {
    const l = v.iso_639_1 ?? null;
    if (l === "tr" || l === "en") return l;
    return l && l === original ? "orig" : null;
  };
  const trailers = [...byType(["Trailer"]), ...byType(["Teaser"])];
  // Türkçede dublajlı ve altyazılı ayrı seçenek (adından anlaşılıyorsa); anlaşılmıyorsa tek "Türkçe".
  const tr = trailers.filter((x) => group(x) === "tr");
  const dub = tr.find((x) => trailerVariant(x.name) === "dub");
  const sub = tr.find((x) => trailerVariant(x.name) === "sub");
  const trPicks = dub || sub ? [dub, sub].filter((x): x is (typeof tr)[number] => !!x) : tr.slice(0, 1);
  for (const v of trPicks)
    out.push({ key: v.key, kind: "trailer", name: v.name ?? "", lang: "tr", variant: trailerVariant(v.name) });
  for (const g of ["en", "orig"]) {
    const v = trailers.find((x) => group(x) === g);
    if (v) out.push({ key: v.key, kind: "trailer", name: v.name ?? "", lang: lang(v) });
  }
  // Hiçbir grupta fragman yoksa (dili belirsiz) en iyi fragman.
  if (!out.length && trailers[0])
    out.push({ key: trailers[0].key, kind: "trailer", name: trailers[0].name ?? "", lang: lang(trailers[0]) });
  for (const c of byType(["Clip"]).slice(0, 2))
    out.push({ key: c.key, kind: "clip", name: c.name ?? "", lang: lang(c) });
  const feat = byType(["Featurette", "Behind the Scenes"])[0];
  if (feat) out.push({ key: feat.key, kind: "featurette", name: feat.name ?? "", lang: lang(feat) });
  return out;
}

// ---------------------------------------------------------------------------
// Yapım şirketleri (film / dizi): aramada kişilerle birlikte, kişi sayfası gibi açılır ("tmdbco:<id>").

export interface CompanyResult {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  knownFor: string | null;
  score: number;
}

/**
 * Adı aramayla eşleşen yapım şirketleri (en fazla 3). Aynı adlı birçok şirket olabiliyor ("A24": ABD'deki bilinen
 * stüdyo ve Londra'daki küçük bir şirket); yapım sayısına göre sıralanır ki bilinen öne geçsin.
 */
export async function searchTmdbCompanies(query: string): Promise<CompanyResult[]> {
  const d = await tmdbGet<{
    results: { id: number; name: string; logo_path: string | null; origin_country: string }[];
  }>("/search/company", { query });
  const candidates = d.results
    .map((c) => ({ c, s: nameMatchScore(c.name, query) }))
    .filter(({ s }) => s > 0)
    .slice(0, 5);
  const counts = await Promise.all(
    candidates.map(({ c }) =>
      Promise.all([
        tmdbGet<{ total_results: number }>("/discover/movie", { with_companies: String(c.id) }),
        tmdbGet<{ total_results: number }>("/discover/tv", { with_companies: String(c.id) }),
      ])
        .then(([m, t]) => m.total_results + t.total_results)
        .catch(() => 0),
    ),
  );
  return candidates
    .map(({ c, s }, i) => ({ c, s, works: counts[i] }))
    .filter(({ works }) => works > 0)
    .sort((a, b) => b.works - a.works)
    .slice(0, 3)
    .map(({ c, s, works }) => ({
      id: `tmdbco:${c.id}`,
      name: c.name,
      role: L("Yapım şirketi", "Production company"),
      photoUrl: c.logo_path ? `${LOGO_BASE}${c.logo_path}` : null,
      knownFor: `${L(`${works} yapım`, `${works} titles`)}${c.origin_country ? ` · ${c.origin_country}` : ""}`,
      score: s + Math.log10(works + 1),
    }));
}

export interface TmdbCompanyDetail {
  name: string;
  logoUrl: string | null;
  description: string | null;
  headquarters: string | null;
  movies: CatalogItem[];
  shows: CatalogItem[];
}

/** Şirket bilgisi ve en bilinen yapımları (film ve dizi, popülerliğe göre). */
export async function getTmdbCompany(id: number): Promise<TmdbCompanyDetail> {
  const [c, movies, shows] = await Promise.all([
    tmdbGet<{ name: string; logo_path: string | null; description: string; headquarters: string }>(
      `/company/${id}`,
      {},
    ),
    tmdbGet<{ results: TmdbResult[] }>("/discover/movie", {
      with_companies: String(id),
      sort_by: "popularity.desc",
      language: tmdbLanguage(),
      "vote_count.gte": "20",
    }),
    tmdbGet<{ results: TmdbResult[] }>("/discover/tv", {
      with_companies: String(id),
      sort_by: "popularity.desc",
      language: tmdbLanguage(),
      "vote_count.gte": "10",
    }),
  ]);
  return {
    name: c.name,
    logoUrl: c.logo_path ? `https://image.tmdb.org/t/p/w185${c.logo_path}` : null,
    description: c.description || null,
    headquarters: c.headquarters || null,
    movies: movies.results.slice(0, 20).map((r) => toCatalogItem({ ...r, media_type: "movie" })),
    shows: shows.results.slice(0, 20).map((r) => toCatalogItem({ ...r, media_type: "tv" })),
  };
}

/** Keşif: Türkçe tür adı → TMDB tür kimliği (film / dizi ayrı; dizide bazı türler birleşik). */
const DISCOVER_TMDB_GENRES: Record<string, { movie?: number; tv?: number }> = {
  Aksiyon: { movie: 28, tv: 10759 },
  Macera: { movie: 12, tv: 10759 },
  Animasyon: { movie: 16, tv: 16 },
  Komedi: { movie: 35, tv: 35 },
  Suç: { movie: 80, tv: 80 },
  Belgesel: { movie: 99, tv: 99 },
  Dram: { movie: 18, tv: 18 },
  Aile: { movie: 10751, tv: 10751 },
  Fantastik: { movie: 14, tv: 10765 },
  Tarih: { movie: 36 },
  Korku: { movie: 27 },
  Müzik: { movie: 10402 },
  Gizem: { movie: 9648, tv: 9648 },
  Romantik: { movie: 10749 },
  "Bilim Kurgu": { movie: 878, tv: 10765 },
  Gerilim: { movie: 53 },
  Savaş: { movie: 10752, tv: 10768 },
  Western: { movie: 37, tv: 37 },
  Çocuk: { tv: 10762 },
};

export const tmdbDiscoverGenres = (type: "movie" | "tv") =>
  Object.entries(DISCOVER_TMDB_GENRES)
    .filter(([, v]) => v[type])
    .map(([k]) => k);

export interface DiscoverParams {
  genres: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number;
  sort: "popular" | "rating" | "newest";
  page: number;
  /** Yapım ülkesi (ISO 3166-1, ör. "KR"); yalnızca film / dizi. */
  country?: string | null;
  /** Türkiye'de bu platformlardan birinde (TMDB sağlayıcı kimlikleri, JustWatch verisi); yalnızca film / dizi. */
  providers?: number[];
}

/** TMDB keşif sorgusunun parametreleri (ayrı: test edilebilsin). */
export function tmdbDiscoverQuery(type: "movie" | "tv", p: DiscoverParams, today: string): Record<string, string> {
  const ids = [...new Set(p.genres.map((g) => DISCOVER_TMDB_GENRES[g]?.[type]).filter((x): x is number => !!x))];
  const dateKey = type === "movie" ? "primary_release_date" : "first_air_date";
  const params: Record<string, string> = {
    language: tmdbLanguage(),
    include_adult: "false",
    page: String(Math.min(Math.max(p.page, 1), 20)),
    sort_by: p.sort === "rating" ? "vote_average.desc" : p.sort === "newest" ? `${dateKey}.desc` : "popularity.desc",
    // Az oylu 10 puanlar listeyi doldurmasın. Ülke / platform süzgecinde (ör. Türk dizileri) havuz küçük: eşik düşük.
    "vote_count.gte": p.sort === "rating" || p.minRating ? (p.country || p.providers?.length ? "50" : "200") : "20",
    // Çıkmamışlar karışmasın: üst sınır en fazla bugün.
    [`${dateKey}.lte`]: p.yearTo && `${p.yearTo}-12-31` < today ? `${p.yearTo}-12-31` : today,
  };
  if (p.yearFrom) params[`${dateKey}.gte`] = `${p.yearFrom}-01-01`;
  if (ids.length) params.with_genres = ids.join("|");
  if (p.minRating) params["vote_average.gte"] = String(p.minRating);
  if (p.country) params.with_origin_country = p.country;
  if (p.providers?.length) {
    // Türkiye'de abonelikle ya da ücretsiz izlenebilenler (kiralık / satılık değil); birden çok platform "ya da".
    params.with_watch_providers = p.providers.join("|");
    params.watch_region = "TR";
    params.with_watch_monetization_types = "flatrate|free|ads";
  }
  return params;
}

/** Yazmadan keşif (film / dizi): tür, yıl aralığı, en düşük puan, ülke, platform, sıralama. Animeler dizi sonuçlarından ayrılır. */
export async function tmdbDiscover(type: "movie" | "tv", p: DiscoverParams): Promise<CatalogItem[]> {
  const d = await tmdbGet<{ results: TmdbResult[] }>(`/discover/${type}`, tmdbDiscoverQuery(type, p, isoDay(0)));
  return d.results.map((r) => toCatalogItem({ ...r, media_type: type })).filter((i) => i.type === type);
}

/** Keşifte sunulan yapım ülkeleri (film / dizi), gösterim sırasıyla. */
export const TMDB_DISCOVER_COUNTRIES = ["TR", "KR", "US", "GB", "JP", "ES", "IN", "FR", "DE", "IT", "MX", "CN"];

const countryCache = new Map<string, { at: number; list: string[] }>();

/**
 * Seçili tür / alt tür / yıl / puan / platformla sonucu olan ülkeler (ör. Hint animasyon dizisi yoksa Hindistan çıkmaz).
 * Ülke başına bir TMDB isteği; 6 saat önbellekte.
 */
export async function tmdbCountryOptions(type: "movie" | "tv", p: DiscoverParams): Promise<string[]> {
  const base = { ...p, country: null, page: 1, sort: "popular" as const };
  const cacheKey = JSON.stringify([type, base.genres, base.yearFrom, base.yearTo, base.minRating, base.providers ?? []]);
  const hit = countryCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.list;
  const today = isoDay(0);
  const counts = await Promise.all(
    TMDB_DISCOVER_COUNTRIES.map((c) =>
      tmdbGet<{ total_results: number }>(`/discover/${type}`, tmdbDiscoverQuery(type, { ...base, country: c }, today))
        .then((d) => d.total_results)
        .catch(() => 1), // Hata: ülke gizlenmesin.
    ),
  );
  const list = TMDB_DISCOVER_COUNTRIES.filter((_, i) => counts[i] > 0);
  countryCache.set(cacheKey, { at: Date.now(), list });
  return list;
}

export interface WatchProviderOption {
  id: number;
  name: string;
  logoUrl: string | null;
}

const providerCache = new Map<string, { at: number; list: WatchProviderOption[] }>();

/**
 * Türkiye'de yaygın platformlar, gösterim sırasıyla (ada göre eşlenir; TMDB kimlikleri değişebiliyor). TMDB'nin kendi
 * sırası Türkiye'de pek kullanılmayanları (DOCSVILLE, Magellan TV…) öne alıyor, yerlileri (Exxen, Gain…) dışarıda
 * bırakıyordu.
 */
const TR_PROVIDERS: RegExp[] = [
  /^netflix$/,
  /^amazon prime video$/,
  /^disney plus$/,
  /^(hbo max|max|blutv)$/,
  /^exxen$/,
  /^gain$/,
  /^tod( tv)?$/,
  /^tabii$/,
  /^puhutv$/,
  /^tv\+$/,
  /^apple tv( ?\+| plus)?$/,
  /^mubi$/,
  /^youtube premium$/,
];

/** TMDB'nin Türkiye listesinden yaygın platformları seçer; mağaza / kanal kayıtları elenir. Az eşleşirse TMDB sırası. */
export function pickTrProviders(
  results: {
    provider_id: number;
    provider_name: string;
    logo_path: string | null;
    display_priorities?: Record<string, number>;
  }[],
): WatchProviderOption[] {
  const toOption = (r: (typeof results)[number]) => ({
    id: r.provider_id,
    name: r.provider_name,
    logoUrl: r.logo_path ? `https://image.tmdb.org/t/p/w92${r.logo_path}` : null,
  });
  const clean = results.filter((r) => !/channel|store|justwatch|with ads|kids/i.test(r.provider_name));
  const picked: WatchProviderOption[] = [];
  for (const re of TR_PROVIDERS) {
    const hit = clean.find(
      (r) => re.test(r.provider_name.trim().toLowerCase()) && !picked.some((p) => p.id === r.provider_id),
    );
    if (hit) picked.push(toOption(hit));
  }
  if (picked.length >= 4) return picked;
  return clean
    .map((r) => ({ r, prio: r.display_priorities?.TR ?? 999 }))
    .sort((a, b) => a.prio - b.prio)
    .slice(0, 14)
    .map(({ r }) => toOption(r));
}

/** Türkiye'deki izleme platformları (TMDB / JustWatch), yaygın olanlar önce; 12 saat önbellekte. */
export async function tmdbWatchProviders(type: "movie" | "tv"): Promise<WatchProviderOption[]> {
  const hit = providerCache.get(type);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.list;
  const d = await tmdbGet<{ results: Parameters<typeof pickTrProviders>[0] }>(`/watch/providers/${type}`, {
    watch_region: "TR",
    language: tmdbLanguage(),
  });
  const list = pickTrProviders(d.results);
  providerCache.set(type, { at: Date.now(), list });
  return list;
}
