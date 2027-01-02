/**
 * Momenta'daki içerik türleri. Manga (manhwa / manhua / one-shot dahil) ve novel (light novel / web novel) ayrı
 * türler: ikisi de AniList'ten gelir ve bölüm / cilt ile ilerler; kitap (Open Library) sayfa ile.
 */
export const MEDIA_TYPES = [
  "movie",
  "tv",
  "anime",
  "manga",
  "novel",
  "game",
  "book",
  "article",
  "music",
  "podcast",
  "audiobook",
  "comic",
  "youtube",
] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

/** Kullanıcının bir içerikle ilişkisi (izledim / oynuyorum / istek listesi ...). */
export const LIBRARY_STATUSES = ["planned", "in_progress", "completed", "dropped"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

/** Dış veri kaynakları. */
export type ExternalSource =
  | "tmdb"
  | "anilist"
  | "igdb"
  | "steam"
  | "openlibrary"
  | "openalex"
  | "applemusic"
  | "itunes"
  | "applebooks"
  | "youtube";

export interface MediaItem {
  id: string;
  type: MediaType;
  title: string;
  originalTitle?: string;
  year?: number;
  posterUrl?: string;
  genres: string[];
}

/** Arayüz dilleri (Türkçe varsayılan). */
export type UiLang = "tr" | "en";

/** Türkçe etiketler — arayüzde kullanılacak. */
export const MEDIA_TYPE_LABELS_TR: Record<MediaType, string> = {
  movie: "Film",
  tv: "Dizi",
  anime: "Anime",
  manga: "Manga",
  novel: "Novel",
  game: "Oyun",
  book: "Kitap",
  article: "Makale",
  music: "Müzik",
  podcast: "Podcast",
  audiobook: "Sesli kitap",
  comic: "Çizgi roman",
  youtube: "YouTube",
};

export const MEDIA_TYPE_LABELS_EN: Record<MediaType, string> = {
  movie: "Movie",
  tv: "TV series",
  anime: "Anime",
  manga: "Manga",
  novel: "Novel",
  game: "Game",
  book: "Book",
  article: "Article",
  music: "Music",
  podcast: "Podcast",
  audiobook: "Audiobook",
  comic: "Comic",
  youtube: "YouTube",
};

/** Arama sonucu — `search` Edge Function'ının döndürdüğü biçim. */
export interface SearchResult {
  id: string;
  type: MediaType;
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterUrl: string | null;
  genres: string[];
  /** TMDB puanı (0-10) ve oy sayısı — sıralama ve gösterim için. */
  voteAverage?: number | null;
  voteCount?: number;
  /** "momenta": kaynağın puanı yok, puan Momenta kullanıcılarının ortalaması (en az 5 oy). */
  ratingSource?: "momenta";
  /** Makalede atıf sayısı (OpenAlex); RSS makalelerinde yok. */
  citations?: number | null;
  /** Oyunda Steam'deki olumlu inceleme oranı (0–100). */
  steamPositive?: number | null;
  /** Kitap ve makalede yazarlar (aramada yazar filtresi için). */
  authors?: string[];
  /** Manga / novel alt etiketi: Manhwa (Kore), Manhua (Çin / Tayvan), One-shot, Light novel. */
  readFormat?: ReadFormat | null;
  /** Animenin biçimi: anime filmi film arayana, anime dizisi dizi arayana da gösterilir. */
  animeKind?: "movie" | "tv";
  /** YouTube: kanal mı seri (oynatma listesi) mi. */
  ytKind?: YoutubeKind | null;
}

export type YoutubeKind = "channel" | "playlist";

/** YouTube kanalı: video değil yayıncı takip edilir ("Takip etmek istiyorum / Takip ediyorum"). */
export function youtubeChannelStatusLabel(status: LibraryStatus, lang: UiLang = "tr"): string {
  if (status === "dropped") return lang === "en" ? "Dropped" : "Bıraktım";
  const tr = { completed: "Takip ettim", in_progress: "Takip ediyorum", planned: "Takip etmek istiyorum" };
  const en = { completed: "Followed", in_progress: "Following", planned: "Want to follow" };
  return (lang === "en" ? en : tr)[status];
}

export interface YoutubeVideo {
  id: string;
  title: string;
  date: string | null;
  thumbUrl: string | null;
  /** Seride sıra (1'den). */
  position?: number;
}

/** Manga ve novel AniList'ten gelir; okuma ilerlemesi mangada bölüm, novelde cilt ile tutulur. */
export const READ_SERIES_TYPES = ["manga", "novel"] as const satisfies readonly MediaType[];
export type ReadSeriesType = (typeof READ_SERIES_TYPES)[number];
export const isReadSeries = (type: MediaType): type is ReadSeriesType => type === "manga" || type === "novel";
/** Okunan türler (durum fiili "okudum"). */
export const isReadType = (type: MediaType): boolean =>
  type === "book" || type === "article" || type === "comic" || isReadSeries(type);
/** Dinlenen türler (durum fiili "dinledim"). */
export const isListenType = (type: MediaType): boolean =>
  type === "music" || type === "podcast" || type === "audiobook";
/** Kapağı kare olan türler (albüm, podcast, sesli kitap, YouTube). */
export const isSquareCover = (type: string | null | undefined): boolean =>
  type === "music" || type === "podcast" || type === "audiobook" || type === "youtube";
/** Oynanan türler (durum fiili "oynadım"). */
export const isPlayType = (type: MediaType): boolean => type === "game";
/** Sayı / bölüm / cilt ile ilerleyen okuma serileri: manga (bölüm), novel (cilt), çizgi roman (sayı). */
export const hasReadProgress = (type: MediaType): boolean => isReadSeries(type) || type === "comic";

/** AniList biçimi: manga (manhwa / manhua dahil), one-shot, novel. */
export type ReadFormat = "manga" | "manhwa" | "manhua" | "one_shot" | "novel";
/** AniList yayın durumu. */
export type PublishStatus = "releasing" | "finished" | "hiatus" | "cancelled" | "not_yet_released";

export type AvailabilityKind = "stream" | "free" | "rent" | "buy" | "store";

export interface Availability {
  provider: string;
  kind: AvailabilityKind;
  logoUrl: string | null;
  url: string | null;
  price: number | null;
  currency: string | null;
  /** Bölgeden bağımsız link (AniList) — Türkiye'de erişilemeyebilir. */
  global?: boolean;
}

export interface CastMember {
  /** "tmdb:123" — kişi sayfasına bağlanır (animede karakterlerde yok). */
  personId?: string;
  name: string;
  character: string | null;
  photoUrl: string | null;
}

/** İçerik detayı — `media-detail` Edge Function'ının döndürdüğü biçim. */
export interface MediaDetail extends SearchResult {
  /** Momenta kullanıcılarının ortalama puanı (en az 5 oy, gizli hesaplar hariç). */
  momentaRating?: { rating: number; votes: number } | null;
  /** Steam inceleme özeti (olumlu oran, toplam inceleme). */
  steamReviews?: { positivePct: number; total: number } | null;
  overview: string | null;
  /** Sizden gelenler eseri ise eserin kimliği. */
  creationId?: string | null;
  tagline: string | null;
  backdropUrl: string | null;
  runtimeMinutes: number | null;
  seasons: number | null;
  episodes: number | null;
  cast: CastMember[];
  /** Animede karakterler (seslendirenleriyle), diğerlerinde oyuncular. */
  castKind?: "actors" | "characters";
  /** Oyunlarda platformlar (PC, PS5, Switch…) ve geliştirici. */
  platforms?: string[];
  developer?: string | null;
  /** Kitap ve makalelerde yazarlar; kitapta sayfa sayısı. */
  authors?: string[];
  /** Müzikte albüm/şarkı ayrımı, şarkı listesi ve 30 saniyelik önizleme. */
  musicKind?: "album" | "track" | null;
  /** Albümde şarkı listesi. Önizleme linkleri birkaç saatte eskir; çalarken `id` ile tazelenir. */
  tracks?: { id: number; position: number; title: string; durationSec: number; previewUrl: string | null }[];
  previewUrl?: string | null;
  /** Podcast bölümleri (en yeni önce); ses linki doğrudan çalınabilir. */
  podcastEpisodes?: {
    id: number;
    title: string;
    date: string | null;
    durationSec: number | null;
    audioUrl: string | null;
    description: string | null;
  }[];
  episodeCount?: number | null;
  /** Bölüm takibi: sezon başına bölüm sayısı. */
  seasonEpisodes?: number[] | null;
  /** Bilgi eski, arkada tazeleniyor: birkaç saniye sonra `fresh` ile yeniden istenir. */
  refreshing?: boolean;
  /** Dizi / anime: yayınlanan son bölüm. */
  lastAired?: { season: number; episode: number } | null;
  /** Sıradaki bölüm ve günü (YYYY-MM-DD). */
  nextAiring?: { season: number; episode: number; date: string } | null;
  /** Eski sürümler için (artık hep boş). */
  deezerId?: number | null;
  /** Apple Music albüm / şarkı kimliği (müzik). */
  appleMusicId?: number | null;
  /** Makalelerde yayımlandığı dergi/konferans, atıf sayısı ve DOI. */
  venue?: string | null;
  citations?: number | null;
  doi?: string | null;
  /** Yönetmen / yaratıcı / yazar — kişi sayfasına bağlanır. */
  people?: { personId: string; name: string; role: string }[];
  pages?: number | null;
  /** YouTube kanalı / serisi: istatistikler, son videolar (kanal) ya da sıralı videolar (seri), kanalın serileri. */
  youtube?: {
    kind: YoutubeKind;
    url: string | null;
    channelTitle: string | null;
    /** Serinin kanalı katalogdaysa içerik kimliği (sayfasına bağlantı). */
    channelMediaId: string | null;
    subscribers: number | null;
    videoCount: number | null;
    itemCount: number | null;
    videos: YoutubeVideo[];
    playlists: { id: string; title: string; thumbUrl: string | null; count: number | null }[];
  } | null;
  /** Çizgi roman: sayı sayısı; sesli kitap / çizgi romanda yayıncı. */
  issues?: number | null;
  publisher?: string | null;
  /** Manga / novel / çizgi roman / sesli kitap: yazar, çizer, okuyan (rol istek dilinde). */
  staff?: { name: string; role: string }[];
  /** Manga / novel: AniList biçimi, yayın durumu, bölüm ve cilt sayısı (devam edenlerde çoğu zaman boş). */
  readFormat?: ReadFormat | null;
  publishStatus?: PublishStatus | null;
  chapters?: number | null;
  volumes?: number | null;
  /** Ülke bazlı "nerede izlenir" listesi (şimdilik yalnızca TR). */
  availability: Availability[];
  /** Kaynak atfı gösterilecek veri sağlayıcıları. */
  sources: string[];
  /** Kaynağa geri bağlantılar (ör. { openlibrary: "https://openlibrary.org/works/…" }); eski sunucuda yok. */
  sourceLinks?: Record<string, string>;
  /** Oyun: mağazalar arası fiyatlar (IsThereAnyDeal), ucuzdan pahalıya. */
  storePrices?: StorePrice[];
  /** Oyun: son bir yılın en düşük fiyatı. */
  priceLow?: { cents: number; currency: string | null } | null;
}

export interface StorePrice {
  shop: string;
  priceCents: number;
  regularCents: number;
  /** İndirim yüzdesi. */
  cut: number;
  currency: string;
  url: string;
  /** Bu mağazanın şimdiye kadarki en düşük fiyatı. */
  storeLow: boolean;
}

/** Kuruş / sent → "1.141,22 ₺" ya da "$29.99". */
export function formatMoney(cents: number, currency: string | null): string {
  const v = cents / 100;
  if (currency === "TRY")
    return `${v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
  if (currency === "USD") return `$${v.toFixed(2)}`;
  if (currency === "EUR") return `€${v.toFixed(2)}`;
  return `${v.toFixed(2)} ${currency ?? ""}`.trim();
}

// ---------------------------------------------------------------------------
// Kütüphane

/** Durum etiketleri içerik türüne göre değişir: film "İzledim", oyun "Oynadım", kitap "Okudum". */
const STATUS_VERBS: Record<MediaType, { completed: string; in_progress: string; planned: string }> = {
  movie: { completed: "İzledim", in_progress: "İzliyorum", planned: "İzleyeceğim" },
  tv: { completed: "İzledim", in_progress: "İzliyorum", planned: "İzleyeceğim" },
  anime: { completed: "İzledim", in_progress: "İzliyorum", planned: "İzleyeceğim" },
  manga: { completed: "Okudum", in_progress: "Okuyorum", planned: "Okuyacağım" },
  novel: { completed: "Okudum", in_progress: "Okuyorum", planned: "Okuyacağım" },
  game: { completed: "Oynadım", in_progress: "Oynuyorum", planned: "Oynayacağım" },
  book: { completed: "Okudum", in_progress: "Okuyorum", planned: "Okuyacağım" },
  article: { completed: "Okudum", in_progress: "Okuyorum", planned: "Okuyacağım" },
  music: { completed: "Dinledim", in_progress: "Dinliyorum", planned: "Dinleyeceğim" },
  podcast: { completed: "Dinledim", in_progress: "Dinliyorum", planned: "Dinleyeceğim" },
  audiobook: { completed: "Dinledim", in_progress: "Dinliyorum", planned: "Dinleyeceğim" },
  comic: { completed: "Okudum", in_progress: "Okuyorum", planned: "Okuyacağım" },
  youtube: { completed: "İzledim", in_progress: "İzliyorum", planned: "İzleyeceğim" },
};

const STATUS_VERBS_EN: Record<MediaType, { completed: string; in_progress: string; planned: string }> = {
  movie: { completed: "Watched", in_progress: "Watching", planned: "Want to watch" },
  tv: { completed: "Watched", in_progress: "Watching", planned: "Want to watch" },
  anime: { completed: "Watched", in_progress: "Watching", planned: "Want to watch" },
  manga: { completed: "Read", in_progress: "Reading", planned: "Want to read" },
  novel: { completed: "Read", in_progress: "Reading", planned: "Want to read" },
  game: { completed: "Played", in_progress: "Playing", planned: "Want to play" },
  book: { completed: "Read", in_progress: "Reading", planned: "Want to read" },
  article: { completed: "Read", in_progress: "Reading", planned: "Want to read" },
  music: { completed: "Listened", in_progress: "Listening", planned: "Want to listen" },
  podcast: { completed: "Listened", in_progress: "Listening", planned: "Want to listen" },
  audiobook: { completed: "Listened", in_progress: "Listening", planned: "Want to listen" },
  comic: { completed: "Read", in_progress: "Reading", planned: "Want to read" },
  youtube: { completed: "Watched", in_progress: "Watching", planned: "Want to watch" },
};

const GENERIC_TR: Record<Exclude<LibraryStatus, "dropped">, string> = {
  planned: "Listemde",
  in_progress: "Devam ediyorum",
  completed: "Bitirdim",
};
const GENERIC_EN: Record<Exclude<LibraryStatus, "dropped">, string> = {
  planned: "On my list",
  in_progress: "In progress",
  completed: "Finished",
};

export function libraryStatusLabel(type: MediaType, status: LibraryStatus, lang: UiLang = "tr"): string {
  if (status === "dropped") return lang === "en" ? "Dropped" : "Bıraktım";
  // Bilinmeyen tür (sunucu bu sürümden yeni bir tür döndürdüyse): genel etiket, uygulama çökmesin.
  const verbs = (lang === "en" ? STATUS_VERBS_EN : STATUS_VERBS)[type] ?? (lang === "en" ? GENERIC_EN : GENERIC_TR);
  return verbs[status];
}

/**
 * Kütüphane ekranındaki bölümler. "planned" ikiye ayrılır:
 * sahip olunanlar "Sırada bekleyenler" (aldım, başlamadım), olmayanlar "İstek listesi".
 */
export type LibrarySection = "in_progress" | "playing" | "listening" | "backlog" | "wishlist" | "completed" | "dropped";

export const LIBRARY_SECTION_LABELS_TR: Record<LibrarySection, string> = {
  in_progress: "Devam edenler",
  // Oyun pek "biten" bir şey değil (tekrar oynanır, rekabetçiler hiç bitmez): oynananlar ayrı rafta.
  playing: "Oynadıklarım",
  // Müzik de bölüm bölüm ilerlenen bir şey değil: dinlenenler ayrı rafta.
  listening: "Dinlediklerim",
  backlog: "Sırada bekleyenler",
  wishlist: "İstek listesi",
  completed: "Bitirdiklerim",
  dropped: "Bıraktıklarım",
};

export const LIBRARY_SECTION_LABELS_EN: Record<LibrarySection, string> = {
  in_progress: "In progress",
  playing: "Playing",
  listening: "Listening",
  backlog: "Backlog",
  wishlist: "Wishlist",
  completed: "Finished",
  dropped: "Dropped",
};

export const LIBRARY_SECTION_ORDER: LibrarySection[] = [
  "in_progress",
  "playing",
  "listening",
  "backlog",
  "wishlist",
  "completed",
  "dropped",
];

export function librarySectionOf(
  entry: Pick<LibraryEntry, "status" | "owned"> & { media?: { type: MediaType } },
): LibrarySection {
  if (entry.status === "planned") return entry.owned ? "backlog" : "wishlist";
  if (entry.status === "in_progress" && entry.media?.type === "game") return "playing";
  if (entry.status === "in_progress" && entry.media?.type === "music") return "listening";
  return entry.status;
}

export interface LibraryEntry {
  status: LibraryStatus;
  rating: number | null;
  /** Satın alınmış / sahip olunan (durumdan bağımsız). */
  owned: boolean;
  ownedPlatform: string | null;
  updatedAt: string;
  /** Dizi / anime ilerlemesi (bölüm 0 = sezona başlanmadı). */
  progress?: { season: number; episode: number } | null;
  /** Yeniden izlemeye başlamadan önceki, daha ileri yer; yeniden izlemiyorsa null. */
  kept?: { season: number; episode: number } | null;
  /** Nerede izliyor (isteğe bağlı; ör. "Netflix"). */
  watchProvider?: string | null;
}

/** Sahiplik platformları (oyunlar için). */
export const OWNED_PLATFORM_LABELS_TR: Record<string, string> = {
  steam: "Steam",
  epic: "Epic",
  gog: "GOG",
  playstation: "PlayStation",
  xbox: "Xbox",
  switch: "Switch",
  physical: "Fiziksel",
  other: "Diğer",
};

export const OWNED_PLATFORM_LABELS_EN: Record<string, string> = {
  ...OWNED_PLATFORM_LABELS_TR,
  physical: "Physical",
  other: "Other",
};

export interface LibraryItem extends LibraryEntry {
  media: SearchResult;
  /** Steam'den gelen toplam oynama süresi (dakika). */
  playtimeMinutes: number | null;
  /** Kaydın nereden geldiği: manual, steam, steam_wishlist, xbox… */
  source: string;
  /** Kütüphaneye ilk eklendiği an (eski sunucuda yok; "Son eklenen" sıralaması). */
  addedAt?: string;
  /**
   * Aynı içerik birden çok kayıtla geldiyse (ör. oyun hem Steam'de hem Xbox'ta) tek kartta birleşir:
   * birleşen kayıtların kaynakları / platformları ve içerik kimlikleri.
   */
  mergedSources?: string[];
  mergedMediaIds?: string[];
  /** Kütüphane kartında ilerleme (+/−) için: sezon başına bölüm, toplam bölüm/cilt/sayı, seri sürüyor mu. */
  track?: {
    seasonEpisodes: number[] | null;
    /** Yayınlanan son bölüm (biliniyorsa). */
    lastAired?: { season: number; episode: number } | null;
    readTotal: number | null;
    ongoing: boolean;
    videoSeries: boolean;
  } | null;
}

// ---------------------------------------------------------------------------
// Yorumlar

export const REVIEW_MAX_LENGTH = 5000;

export interface Review {
  id: string;
  body: string;
  hasSpoiler: boolean;
  createdAt: string;
  updatedAt: string | null;
  author: {
    id: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
  /** Yazarın bu içeriğe verdiği puan ve kütüphane durumu. */
  authorRating: number | null;
  authorStatus: LibraryStatus | null;
  likes: number;
  replies: number;
  likedByMe: boolean;
}

export interface ReviewReply {
  id: string;
  body: string;
  hasSpoiler: boolean;
  createdAt: string;
  author: { id: string; username: string; displayName: string | null; avatarUrl: string | null };
}

// ---------------------------------------------------------------------------
// Kişiler

/** Aramada çıkan kişi (oyuncu, yönetmen, yazar). */
export interface PersonSummary {
  /** "tmdb:525" ya da "ol:OL97057A" */
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  knownFor: string | null;
}

export interface PersonDetail {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  bio: string | null;
  born: string | null;
  /** key: dilden bağımsız grup anahtarı (eski sunucuda yok); title: isteğin dilinde. */
  groups: { key?: string; title: string; items: (SearchResult & { credit: string | null })[] }[];
}

// ---------------------------------------------------------------------------
// Sosyal

export interface UserSummary {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Destekçi rozeti (yalnızca profil sorgularında dolu). */
  isSupporter?: boolean;
  /** Gizli hesap: içeriğini yalnızca takipçileri görür (yalnızca profil sorgularında dolu). */
  isPrivate?: boolean;
}

export interface FeedItem {
  kind: "library" | "review" | "list" | "meme" | "creation" | "post";
  at: string;
  user: UserSummary;
  media: { id: string; type: MediaType; title: string; posterUrl: string | null };
  status: LibraryStatus | null;
  rating: number | null;
  body: string | null;
  hasSpoiler: boolean;
  /** kind = "list" iken: listenin bilgisi (media, listenin ilk öğesidir). */
  list: { id: string; title: string; count: number; covers: string[] } | null;
  /** kind = "creation" iken: Sizden gelenler eseri (body = üreticinin açıklaması, media.posterUrl = kapak). */
  creation?: { id: string; kind: CreationKind } | null;
  /** kind = "post" iken: akıştan yazılan gönderi (body = metin, media.id boşsa içeriğe bağlı değil). */
  post?: { id: string } | null;
  /** kind = "meme" iken: görsel ve yazılar. */
  meme?: MemeImage | null;
  /** Akış > Sana özel: neden gösterildiği ("Kütüphanende de var" vb.). */
  reason?: string | null;
  /** kind = "library" iken: aynı kişinin bu içeriğe yorumu ("izledi" kartında yorumla birlikte gösterilir). */
  review?: { body: string; hasSpoiler: boolean } | null;
  /** Takip ettiklerinden yeniden gönderenler: kaç kişi, ilk iki ismi ("Ayşe ve 2 kişi yeniden gönderdi"). */
  reposts?: { count: number; names: string[] } | null;
}

// ---------------------------------------------------------------------------
// Listeler

export interface ListSummary {
  id: string;
  owner: UserSummary;
  title: string;
  description: string | null;
  isPublic: boolean;
  updatedAt: string;
  itemCount: number;
  likeCount: number;
  likedByMe: boolean;
  /** Kapak kolajı için ilk 4 poster. */
  covers: string[];
  types: MediaType[];
}

export interface ListEntry {
  media: SearchResult;
  /** Müzikte: şarkı mı albüm mü. */
  musicKind?: "track" | "album";
  position: number;
  note: string | null;
}

export interface Recommendation {
  id: string;
  from: UserSummary;
  media: { id: string; type: MediaType; title: string; posterUrl: string | null; year: number | null };
  note: string | null;
  createdAt: string;
  readAt: string | null;
}

/** Kutudaki bir öneri konuşması (gelen ya da gönderilen). */
export interface RecommendationThread {
  id: string;
  direction: "received" | "sent";
  createdAt: string;
  note: string | null;
  /** Gelen öneri ilk kez açıldı mı (gönderilende anlamsız). */
  recReadAt: string | null;
  other: UserSummary;
  /** Önerilen içerik; liste önerisinde null (o zaman `list` dolu). İkisi de null: önerisiz düz sohbet. */
  media: { id: string; type: MediaType; title: string; posterUrl: string | null; year: number | null } | null;
  list: { id: string; title: string; count: number; covers: string[] } | null;
  lastMessage: { body: string; at: string; fromMe: boolean; deleted?: boolean; reported?: boolean } | null;
  unread: number;
  /** Bu kişiyle sohbeti sildiğin an: o zamana kadarki öneri ve mesajlar sana görünmez. */
  clearedAt?: string | null;
}

/** Öneri başlığı / posteri (içerik ya da liste); düz sohbette boş. */
export const threadTitle = (t: RecommendationThread) => t.media?.title ?? t.list?.title ?? "";
export const threadPoster = (t: RecommendationThread) => t.media?.posterUrl ?? t.list?.covers[0] ?? null;

export interface ChatMessage {
  id: string;
  /** Mesajın altına yazıldığı öneri. */
  recommendationId: string;
  /** Mesaj bir anketse kimliği; metni sorudur, kart kendisi gösterir. */
  pollId?: string | null;
  senderId: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  /** Karşı tarafın gördüğü okundu zamanı (okuyan "Görüldü bilgisi"ni kapattıysa boş). */
  seenAt?: string | null;
  /** Mesaja eklenmiş meme / GIF (yazısız da olabilir). */
  meme: MemeImage | null;
  /** KLIPY GIF'i ya da çıkartması (Klipy adresinden gösterilir). */
  gif?: ChatGif | null;
  /** Akıştan gönderilen paylaşımın bağı; kart bakanın yetkisiyle açılır. */
  post?: { type: "library" | "review" | "meme" | "creation" | "list" | "post"; id: string } | null;
  /** Yanıtladığı mesaj (aynı önerinin altında). */
  replyTo?: string | null;
  /** Öneri kartındaki "Yanıtla" ile yazıldı. */
  repliesRec?: boolean;
  /** Gönderen sildi: içerik yok, yerinde "silindi" yazar. */
  deleted?: boolean;
  /** Sen şikâyet ettin: içeriği sana gösterilmez. */
  reported?: boolean;
}

export interface ChatGif {
  kind: "gif" | "sticker";
  slug: string;
  url: string;
  width: number;
  height: number;
}

// ---------------------------------------------------------------------------
// Memeler

export interface MemeImage {
  id: string;
  imageUrl: string;
  /** genişlik / yükseklik */
  aspect: number;
  topText: string | null;
  bottomText: string | null;
}

export interface Meme extends MemeImage {
  createdAt: string;
  hasSpoiler: boolean;
  user: UserSummary;
  /** Bağlı içerik; "Sizden gelenler"deki bağımsız GIF / memelerde yok. */
  media: { id: string; type: MediaType; title: string } | null;
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
  /** Kaynak sahne (aynı kareden / aynı videodan yapılan memeleri gruplamak için). */
  scene?: string | null;
  /** Videolu (fragman kesiti dublajı ya da kendi videon): "kesit"; değilse görsel "anlık". */
  isClip?: boolean;
}

// ---------------------------------------------------------------------------
// Sizden gelenler

export type CreationKind = "article" | "book" | "film" | "series" | "animation" | "game" | "music";

export const CREATION_KIND_LABELS_TR: Record<CreationKind, string> = {
  article: "Makale",
  book: "Kitap",
  film: "Kısa film",
  series: "Dizi",
  animation: "Animasyon",
  game: "Bağımsız oyun",
  music: "Müzik",
};

export const CREATION_KIND_LABELS_EN: Record<CreationKind, string> = {
  article: "Article",
  book: "Book",
  film: "Short film",
  series: "Series",
  animation: "Animation",
  game: "Indie game",
  music: "Music",
};

/** Eserin kütüphanedeki içerik türü (durum adları için: İzleyeceğim, Okuyacağım…). */
export const CREATION_MEDIA_TYPE: Record<CreationKind, MediaType> = {
  article: "article",
  book: "book",
  film: "movie",
  animation: "movie",
  series: "tv",
  game: "game",
  music: "music",
};

export interface Creation {
  id: string;
  createdAt: string;
  kind: CreationKind;
  title: string;
  description: string;
  /** Makale metni (listede ilk 300 karakter). */
  body: string | null;
  coverUrl: string | null;
  linkUrl: string | null;
  hasSpoiler: boolean;
  user: UserSummary;
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
  critiqueCount: number;
  /** Çıkış tarihi (YYYY-AA-GG); gelecekteyse takvime eklenebilir. */
  releaseDate: string | null;
  /** Kütüphane / takvim için içerik kaydı. */
  mediaId: string | null;
  /** Benim kütüphanemdeki durumu. */
  myStatus: LibraryStatus | null;
}

export interface CommunityComment {
  id: string;
  createdAt: string;
  body: string;
  isCritique: boolean;
  user: UserSummary;
  /** Cevapsa ana yorumun kimliği (tek seviye). */
  parentId?: string | null;
  likeCount?: number;
  likedByMe?: boolean;
  /** KLIPY GIF'i ya da çıkartması. */
  gif?: ChatGif | null;
  /** Eklenen anlık / kesit; `memeGone`: silindi ya da sana kapalı. */
  meme?: (MemeImage & { hasSpoiler: boolean }) | null;
  memeGone?: boolean;
}

/** Eser türüne göre zorunlu bağlantı (boş ve sahte paylaşımlar dolmasın): döner hata metni ya da null. */
export function creationLinkError(kind: string, url: string, lang: UiLang = "tr"): string | null {
  const m = CREATION_LINK_MESSAGES[lang];
  const u = url.trim();
  if (!u) return m.required[kind] ?? m.addLink;
  let host: string;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:") return m.https;
    host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  } catch {
    return m.invalid;
  }
  if (!host.includes(".") || /^[\d.]+$/.test(host)) return m.invalid;
  const is = (...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));
  const video = is("youtube.com", "youtu.be", "vimeo.com");
  switch (kind) {
    case "film":
    case "series":
    case "animation":
      return video ? null : m.required.film;
    case "game":
      return video || is("steampowered.com", "itch.io") ? null : m.required.game;
    case "music":
      return is("youtube.com", "youtu.be", "spotify.com", "spotify.link") ? null : m.required.music;
    default:
      return null;
  }
}

const CREATION_LINK_MESSAGES: Record<
  UiLang,
  { addLink: string; https: string; invalid: string; required: Record<string, string> }
> = {
  tr: {
    addLink: "Bir bağlantı ekle.",
    https: "Bağlantı https:// ile başlamalı.",
    invalid: "Bağlantı geçersiz.",
    required: {
      article: "Makalenin bağlantısını (dergi, blog) ekle ya da metnini yaz.",
      book: "Kitabın satıldığı ya da okunabildiği yerin bağlantısını ekle.",
      film: "Fragman ya da video için YouTube veya Vimeo bağlantısı ekle.",
      series: "Fragman ya da bölümler için YouTube veya Vimeo bağlantısı ekle.",
      animation: "YouTube ya da Vimeo bağlantısı ekle.",
      game: "Steam (ya da itch.io) sayfası veya YouTube / Vimeo fragmanı ekle.",
      music: "YouTube ya da Spotify bağlantısı ekle.",
    },
  },
  en: {
    addLink: "Add a link.",
    https: "The link must start with https://.",
    invalid: "The link is invalid.",
    required: {
      article: "Add a link to the article (journal, blog) or write its text.",
      book: "Add a link to where the book is sold or can be read.",
      film: "Add a YouTube or Vimeo link for the trailer or video.",
      series: "Add a YouTube or Vimeo link for the trailer or episodes.",
      animation: "Add a YouTube or Vimeo link.",
      game: "Add a Steam (or itch.io) page or a YouTube / Vimeo trailer.",
      music: "Add a YouTube or Spotify link.",
    },
  },
};
